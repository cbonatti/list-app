import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  internalAction,
  internalMutation,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import { Id } from "./_generated/dataModel";
import {
  draftItemValidator,
  normalizeHintName,
  sanitizeQuantity,
  normalizeUnit,
} from "./lib/draft";
import { requireListAccess, requireUser } from "./lib/auth";

import { MAX_SPEECH_BYTES, transcribeShortAudio } from "./lib/speech";

export const voiceStatus = query({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    return {
      enabled:
        process.env.VOICE_DISABLED !== "1" &&
        Boolean(process.env.AZURE_SPEECH_KEY),
    };
  },
});

export const generateUploadUrl = mutation({
  args: { listId: v.id("lists") },
  handler: async (ctx, { listId }) => {
    await requireListAccess(ctx, listId);
    assertVoiceEnabled();
    return await ctx.storage.generateUploadUrl();
  },
});

export const startIntake = mutation({
  args: {
    listId: v.id("lists"),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    return await createIntakeRecord(ctx, args);
  },
});

export const getIntake = query({
  args: { intakeId: v.id("intakes") },
  handler: async (ctx, { intakeId }) => {
    const intake = await ctx.db.get(intakeId);
    if (!intake) return null;
    await requireListAccess(ctx, intake.listId, "editor");
    return intake;
  },
});

export const latestPending = query({
  args: { listId: v.id("lists") },
  handler: async (ctx, { listId }) => {
    await requireListAccess(ctx, listId, "editor");
    const intakes = await ctx.db
      .query("intakes")
      .withIndex("by_list", (q) => q.eq("listId", listId))
      .collect();
    const pending = intakes
      .filter((row) => row.committedAt === undefined)
      .sort((a, b) => b._creationTime - a._creationTime);
    return pending[0] ?? null;
  },
});

export const commitItems = mutation({
  args: {
    intakeId: v.id("intakes"),
    items: v.array(
      v.object({
        name: v.string(),
        quantity: v.optional(v.number()),
        unit: v.optional(v.string()),
        categoryId: v.optional(v.id("categories")),
        raw: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, { intakeId, items }) => {
    const intake = await ctx.db.get(intakeId);
    if (!intake) throw new Error("Revisão não encontrada");
    if (intake.committedAt) throw new Error("Essa revisão já foi gravada");

    const { user, list } = await requireListAccess(
      ctx,
      intake.listId,
      "editor",
    );

    if (
      intake.status !== "done" &&
      !(intake.status === "failed" && intake.transcript)
    ) {
      throw new Error("Aguarde o processamento terminar");
    }
    const originals = intake.draftItems ?? [];
    let added = 0;

    for (const [index, item] of items.entries()) {
      const name = item.name.trim();
      if (!name) continue;

      if (item.categoryId) {
        const category = await ctx.db.get(item.categoryId);
        if (!category || category.userId !== list.ownerId) {
          throw new Error("Categoria inválida");
        }
      }

      await ctx.db.insert("items", {
        listId: intake.listId,
        name,
        quantity: sanitizeQuantity(item.quantity),
        unit: normalizeUnit(item.unit),
        categoryId: item.categoryId,
        addedBy: user._id,
        source: "voice",
        sortOrder: Date.now() + index,
      });
      added += 1;

      const original =
        originals.find((row) => row.raw === item.raw) ?? originals[index];
      const changed =
        item.categoryId && original?.categoryId !== item.categoryId;
      if (changed && item.categoryId) {
        const normalizedName = normalizeHintName(name);
        if (normalizedName) {
          const existing = await ctx.db
            .query("categoryHints")
            .withIndex("by_user_name", (q) =>
              q.eq("userId", list.ownerId).eq("normalizedName", normalizedName),
            )
            .unique();
          if (existing) {
            await ctx.db.patch(existing._id, { categoryId: item.categoryId });
          } else {
            await ctx.db.insert("categoryHints", {
              userId: list.ownerId,
              normalizedName,
              categoryId: item.categoryId,
            });
          }
        }
      }
    }

    if (added === 0) throw new Error("Nenhum item para gravar");
    await ctx.db.patch(intakeId, { committedAt: Date.now() });
    return added;
  },
});

export const discardIntake = mutation({
  args: { intakeId: v.id("intakes") },
  handler: async (ctx, { intakeId }) => {
    const intake = await ctx.db.get(intakeId);
    if (!intake) return;
    await requireListAccess(ctx, intake.listId, "editor");
    await ctx.db.patch(intakeId, { committedAt: Date.now(), running: false });
    await deleteAudio(ctx, intake.storageId);
  },
});

// Only this authenticated mutation may request a retry. The scheduled worker is internal.
export const processAudio = mutation({
  args: { intakeId: v.id("intakes") },
  handler: async (ctx, { intakeId }) => {
    const intake = await ctx.db.get(intakeId);
    if (!intake) throw new Error("Revisão não encontrada");
    const { user } = await requireListAccess(ctx, intake.listId);
    assertVoiceEnabled();
    if (intake.committedAt || intake.status === "done") return { intakeId };
    if (intake.processingUntil && intake.processingUntil > Date.now())
      return { intakeId };
    if (!intake.transcript && !(await ctx.db.system.get(intake.storageId))) {
      throw new Error(
        "Áudio expirou. Grave novamente ou adicione os itens na mão.",
      );
    }
    await enqueue(ctx, intakeId, user._id, (intake.attempt ?? 0) + 1);
    return { intakeId };
  },
});

function assertVoiceEnabled() {
  if (process.env.VOICE_DISABLED === "1")
    throw new Error("Voz desligada neste ambiente");
  if (!process.env.AZURE_SPEECH_KEY)
    throw new Error("Voz indisponível neste momento");
}

async function deleteAudio(ctx: MutationCtx, storageId: Id<"_storage">) {
  if (await ctx.db.system.get(storageId)) await ctx.storage.delete(storageId);
}

async function enqueue(
  ctx: MutationCtx,
  intakeId: Id<"intakes">,
  userId: Id<"users">,
  attempt: number,
) {
  const intake = await ctx.db.get(intakeId);
  await ctx.db.patch(intakeId, {
    attempt,
    userId,
    running: false,
    processingUntil: Date.now() + 180_000,
    status: intake?.transcript ? "classifying" : "transcribing",
    error: undefined,
  });
  await ctx.scheduler.runAfter(0, internal.audio.runProcessing, {
    intakeId,
    attempt,
  });
  await ctx.scheduler.runAfter(180_000, internal.audio.expireProcessing, {
    intakeId,
    attempt,
  });
}

// Scheduled functions do not inherit the caller's authentication.
async function requesterHasAccess(
  ctx: MutationCtx,
  listId: Id<"lists">,
  userId: Id<"users">,
) {
  const list = await ctx.db.get(listId);
  if (!list || list.archivedAt !== undefined || !(await ctx.db.get(userId)))
    return false;
  if (list.ownerId === userId) return true;
  return Boolean(
    await ctx.db
      .query("links")
      .withIndex("by_to", (q) => q.eq("toId", userId))
      .filter((q) => q.eq(q.field("fromId"), list.ownerId))
      .first(),
  );
}

async function releaseSpeechSlot(
  ctx: MutationCtx,
  intakeId: Id<"intakes">,
  attempt: number,
) {
  const slot = await ctx.db
    .query("speechSlots")
    .withIndex("by_name", (q) => q.eq("name", "azure"))
    .unique();
  if (slot?.intakeId === intakeId && slot.attempt === attempt)
    await ctx.db.delete(slot._id);
}

const attemptArgs = { intakeId: v.id("intakes"), attempt: v.number() };

export const beginProcessing = internalMutation({
  args: attemptArgs,
  handler: async (ctx, { intakeId, attempt }) => {
    const intake = await ctx.db.get(intakeId);
    if (
      !intake ||
      intake.attempt !== attempt ||
      intake.committedAt ||
      intake.running ||
      !intake.processingUntil ||
      intake.processingUntil <= Date.now() ||
      intake.status === "done" ||
      intake.status === "failed"
    )
      return null;
    if (
      process.env.VOICE_DISABLED === "1" ||
      !(await requesterHasAccess(ctx, intake.listId, intake.userId))
    ) {
      await ctx.db.patch(intakeId, {
        status: "failed",
        error: "Processamento cancelado: voz desligada ou acesso removido.",
        processingUntil: undefined,
      });
      await deleteAudio(ctx, intake.storageId);
      return null;
    }
    if (!intake.transcript) {
      const slot = await ctx.db
        .query("speechSlots")
        .withIndex("by_name", (q) => q.eq("name", "azure"))
        .unique();
      if (slot && slot.expiresAt > Date.now()) {
        await ctx.scheduler.runAfter(3000, internal.audio.runProcessing, {
          intakeId,
          attempt,
        });
        return null;
      }
      const next = {
        name: "azure",
        intakeId,
        attempt,
        expiresAt: Date.now() + 120_000,
      };
      if (slot) await ctx.db.replace(slot._id, next);
      else await ctx.db.insert("speechSlots", next);
    }
    await ctx.db.patch(intakeId, { running: true });
    return intake;
  },
});

export const setTranscript = internalMutation({
  args: { ...attemptArgs, transcript: v.string() },
  handler: async (ctx, { intakeId, attempt, transcript }) => {
    await releaseSpeechSlot(ctx, intakeId, attempt);
    const intake = await ctx.db.get(intakeId);
    if (
      !intake ||
      intake.attempt !== attempt ||
      intake.committedAt ||
      !intake.running
    )
      return false;
    await ctx.db.patch(intakeId, {
      transcript,
      status: "classifying",
      error: undefined,
    });
    await deleteAudio(ctx, intake.storageId);
    return true;
  },
});

export const finishIntake = internalMutation({
  args: { ...attemptArgs, draftItems: v.array(draftItemValidator) },
  handler: async (ctx, { intakeId, attempt, draftItems }) => {
    const intake = await ctx.db.get(intakeId);
    if (
      !intake ||
      intake.attempt !== attempt ||
      intake.committedAt ||
      !intake.running
    )
      return;
    const allowed = await requesterHasAccess(ctx, intake.listId, intake.userId);
    const list = await ctx.db.get(intake.listId);
    const categories = list
      ? await ctx.db
          .query("categories")
          .withIndex("by_user", (q) => q.eq("userId", list.ownerId))
          .collect()
      : [];
    const fallback = categories.find((c) => c.isFallback);
    const currentDrafts = draftItems.map((item) =>
      categories.some((c) => c._id === item.categoryId)
        ? item
        : {
            ...item,
            categoryId: fallback?._id,
            resolvedBy: "fallback" as const,
          },
    );
    await ctx.db.patch(intakeId, {
      draftItems: allowed ? currentDrafts : undefined,
      status: allowed ? "done" : "failed",
      error: allowed ? undefined : "O acesso à lista foi removido.",
      running: false,
      processingUntil: undefined,
    });
  },
});

export const failIntake = internalMutation({
  args: { ...attemptArgs, error: v.string() },
  handler: async (ctx, { intakeId, attempt, error }) => {
    await releaseSpeechSlot(ctx, intakeId, attempt);
    const intake = await ctx.db.get(intakeId);
    if (
      !intake ||
      intake.attempt !== attempt ||
      intake.committedAt ||
      !intake.running
    )
      return;
    await ctx.db.patch(intakeId, {
      status: "failed",
      error,
      running: false,
      processingUntil: undefined,
    });
  },
});

export const expireProcessing = internalMutation({
  args: attemptArgs,
  handler: async (ctx, { intakeId, attempt }) => {
    const intake = await ctx.db.get(intakeId);
    if (
      !intake ||
      intake.attempt !== attempt ||
      intake.committedAt ||
      !intake.processingUntil
    )
      return;
    await ctx.db.patch(intakeId, {
      status: "failed",
      error: "O processamento demorou demais. Tente novamente.",
      running: false,
      processingUntil: undefined,
    });
  },
});

export const cleanupAudio = internalMutation({
  args: { intakeId: v.id("intakes") },
  handler: async (ctx, { intakeId }) => {
    const intake = await ctx.db.get(intakeId);
    if (!intake) return;
    await deleteAudio(ctx, intake.storageId);
    if (!intake.transcript && !intake.committedAt && intake.status !== "done") {
      await ctx.db.patch(intakeId, {
        status: "failed",
        error: "Áudio expirou. Grave novamente ou adicione os itens na mão.",
        running: false,
        processingUntil: undefined,
      });
    }
  },
});

export const runProcessing = internalAction({
  args: attemptArgs,
  handler: async (ctx, args) => {
    const intake = await ctx.runMutation(internal.audio.beginProcessing, args);
    if (!intake) return;
    try {
      let transcript = intake.transcript?.trim() ?? "";
      if (!transcript) {
        transcript = await transcribeAzure(ctx, intake.storageId);
        const accepted = await ctx.runMutation(internal.audio.setTranscript, {
          ...args,
          transcript,
        });
        if (!accepted) return;
      }
      const draftItems = await ctx.runAction(internal.classify.classify, {
        listId: intake.listId,
        transcript,
      });
      await ctx.runMutation(internal.audio.finishIntake, {
        ...args,
        draftItems,
      });
    } catch (err) {
      await ctx.runMutation(internal.audio.failIntake, {
        ...args,
        error: friendlyError(err instanceof Error ? err.message : String(err)),
      });
    }
  },
});

async function createIntakeRecord(
  ctx: MutationCtx,
  args: { listId: Id<"lists">; storageId: Id<"_storage"> },
) {
  const { user } = await requireListAccess(ctx, args.listId);
  assertVoiceEnabled();
  const existing = await ctx.db
    .query("intakes")
    .withIndex("by_storage", (q) => q.eq("storageId", args.storageId))
    .unique();
  if (existing) {
    if (existing.listId !== args.listId || existing.userId !== user._id)
      throw new Error("Áudio já associado a outra revisão");
    return existing._id;
  }
  const metadata = await ctx.db.system.get(args.storageId);
  if (!metadata || metadata.size === 0 || metadata.size > MAX_SPEECH_BYTES)
    throw new Error("Áudio inválido ou maior que 2 MB");
  const intakeId = await ctx.db.insert("intakes", {
    ...args,
    userId: user._id,
    status: "transcribing",
  });
  await enqueue(ctx, intakeId, user._id, 1);
  // Failed recordings remain available for retry for at most one day.
  await ctx.scheduler.runAfter(
    24 * 60 * 60 * 1000,
    internal.audio.cleanupAudio,
    { intakeId },
  );
  return intakeId;
}

async function transcribeAzure(
  ctx: { storage: { get: (id: Id<"_storage">) => Promise<Blob | null> } },
  storageId: Id<"_storage">,
) {
  const blob = await ctx.storage.get(storageId);
  if (!blob) throw new Error("Áudio não encontrado no storage");
  return transcribeShortAudio(blob);
}

function friendlyError(message: string) {
  if (message.includes("429")) {
    return "A transcrição está ocupada. Escreve o item na mão ou tenta de novo em instantes.";
  }
  if (message.includes("AZURE_SPEECH_KEY")) {
    return "Falta a chave da Azure no Convex.";
  }
  if (message.startsWith("Azure:") || message.startsWith("Áudio:"))
    return message;
  if (message.includes("entender o áudio"))
    return "Não consegui entender o áudio. Grave novamente.";
  return "Não foi possível processar agora. Tente novamente ou use o texto disponível.";
}
