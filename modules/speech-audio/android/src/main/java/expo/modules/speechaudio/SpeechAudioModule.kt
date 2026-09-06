package expo.modules.speechaudio

import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import android.os.SystemClock
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.UUID

/** Decode the recorder's mono 16 kHz AAC using Android's system codec, without a server converter. */
class SpeechAudioModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SpeechAudio")
    AsyncFunction("toWav") { uri: String -> decodeWav(uri) }
    AsyncFunction("removeWav") { uri: String ->
      val file = cacheFile(uri)
      require(file.name.startsWith("speech-") && file.extension == "wav") { "Arquivo inválido" }
      file.delete()
      Unit
    }
  }

  private fun cacheFile(uri: String): File {
    val context = appContext.reactContext ?: error("App indisponível")
    val parsed = Uri.parse(uri)
    require(parsed.scheme == "file") { "URI de áudio inválida" }
    val file = File(requireNotNull(parsed.path)).canonicalFile
    require(file.path.startsWith(context.cacheDir.canonicalPath + File.separator)) { "Áudio fora do cache do app" }
    return file
  }

  private fun checkPcm(format: MediaFormat) {
    require(format.getInteger(MediaFormat.KEY_SAMPLE_RATE) == 16000 &&
      format.getInteger(MediaFormat.KEY_CHANNEL_COUNT) == 1) { "O gravador deve usar 16 kHz mono" }
    if (format.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
      require(format.getInteger(MediaFormat.KEY_PCM_ENCODING) == AudioFormat.ENCODING_PCM_16BIT) { "PCM deve ter 16 bits" }
    }
  }

  private fun decodeWav(uri: String): String {
    val source = cacheFile(uri)
    require(source.isFile && source.length() in 1..5_000_000L) { "Gravação inválida" }
    val output = File(source.parentFile, "speech-${UUID.randomUUID()}.wav")
    val extractor = MediaExtractor()
    var codec: MediaCodec? = null
    var started = false
    try {
      extractor.setDataSource(source.path)
      val track = (0 until extractor.trackCount).firstOrNull {
        extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
      } ?: error("Gravação sem áudio")
      extractor.selectTrack(track)
      val format = extractor.getTrackFormat(track)
      checkPcm(format)
      val decoder = MediaCodec.createDecoderByType(requireNotNull(format.getString(MediaFormat.KEY_MIME)))
      codec = decoder
      decoder.configure(format, null, null, 0)
      decoder.start()
      started = true
      val info = MediaCodec.BufferInfo()
      val deadline = SystemClock.elapsedRealtime() + 30_000
      var inputEnded = false
      var outputEnded = false
      var byteCount = 0
      RandomAccessFile(output, "rw").use { file ->
        file.write(ByteArray(44))
        while (!outputEnded) {
          check(SystemClock.elapsedRealtime() < deadline) { "A conversão do áudio demorou demais" }
          if (!inputEnded) {
            val index = decoder.dequeueInputBuffer(10_000)
            if (index >= 0) {
              val buffer = requireNotNull(decoder.getInputBuffer(index))
              buffer.clear()
              val count = extractor.readSampleData(buffer, 0)
              if (count < 0) {
                decoder.queueInputBuffer(index, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                inputEnded = true
              } else {
                decoder.queueInputBuffer(index, 0, count, extractor.sampleTime, 0)
                extractor.advance()
              }
            }
          }
          val index = decoder.dequeueOutputBuffer(info, 10_000)
          if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) checkPcm(decoder.outputFormat)
          if (index >= 0) {
            try {
              if (info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
                require(byteCount + info.size <= 16000 * 2 * 60) { "Gravação ultrapassa 60 segundos" }
                val buffer = requireNotNull(decoder.getOutputBuffer(index))
                buffer.position(info.offset)
                buffer.limit(info.offset + info.size)
                val chunk = ByteArray(info.size)
                buffer.get(chunk)
                file.write(chunk)
                byteCount += chunk.size
              }
              outputEnded = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
            } finally {
              decoder.releaseOutputBuffer(index, false)
            }
          }
        }
        require(byteCount > 0 && byteCount % 2 == 0) { "Gravação vazia ou inválida" }
        file.seek(0)
        file.write(wavHeader(byteCount))
      }
      return Uri.fromFile(output).toString()
    } catch (error: Throwable) {
      output.delete()
      throw error
    } finally {
      if (started) runCatching { codec?.stop() }
      codec?.release()
      extractor.release()
    }
  }

  private fun wavHeader(size: Int): ByteArray = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN).apply {
    put("RIFF".toByteArray(Charsets.US_ASCII)); putInt(36 + size)
    put("WAVEfmt ".toByteArray(Charsets.US_ASCII)); putInt(16)
    putShort(1); putShort(1); putInt(16000); putInt(32000)
    putShort(2); putShort(16)
    put("data".toByteArray(Charsets.US_ASCII)); putInt(size)
  }.array()
}
