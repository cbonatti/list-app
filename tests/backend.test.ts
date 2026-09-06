/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { wavFixture } from "./wav";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";
const modules = import.meta.glob("../convex/**/*.*s");

async function setup() {
  const t = convexTest(schema, modules);
  const owner = t.withIdentity({
    subject: "ana",
    email: "ana@example.com",
    emailVerified: true,
  });
  const editor = t.withIdentity({
    subject: "bruno",
    email: "bruno@example.com",
    emailVerified: true,
  });
  const outsider = t.withIdentity({
    subject: "caio",
    email: "caio@example.com",
    emailVerified: true,
  });
  const ownerId = await owner.mutation(api.users.ensureMe);
  const editorId = await editor.mutation(api.users.ensureMe);
  await outsider.mutation(api.users.ensureMe);
  const listId = await owner.mutation(api.lists.create, { name: "Mercado" });
  const linkId = await owner.mutation(api.links.addEmail, {
    email: " BRUNO@example.com ",
  });
  const storageId = await t.run((ctx) =>
    ctx.storage.store(new Blob([wavFixture()], { type: "audio/wav" })),
  );
  return {
    t,
    owner,
    editor,
    outsider,
    ownerId,
    editorId,
    listId,
    linkId,
    storageId,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("AZURE_SPEECH_KEY", "test-key");
  vi.stubEnv("VOICE_DISABLED", "0");
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("permissões e ciclo de voz", () => {
  it("agenda automaticamente, reutiliza o intake e bloqueia reenvios concorrentes", async () => {
    const { t, owner, listId, storageId } = await setup();
    const intakeId = await owner.mutation(api.audio.startIntake, {
      listId,
      storageId,
    });
    expect(
      await owner.mutation(api.audio.startIntake, { listId, storageId }),
    ).toBe(intakeId);
    await Promise.all([
      owner.mutation(api.audio.processAudio, { intakeId }),
      owner.mutation(api.audio.processAudio, { intakeId }),
    ]);
    expect(
      (await owner.query(api.audio.getIntake, { intakeId }))?.attempt,
    ).toBe(1);
    const jobs = await t.run((ctx) =>
      ctx.db.system.query("_scheduled_functions").collect(),
    );
    expect(jobs.filter((j) => j.name.includes("runProcessing"))).toHaveLength(
      1,
    );
    expect(
      await t.mutation(internal.audio.beginProcessing, {
        intakeId,
        attempt: 1,
      }),
    ).not.toBeNull();
    expect(
      await t.mutation(internal.audio.beginProcessing, {
        intakeId,
        attempt: 1,
      }),
    ).toBeNull();
  });
  it("nega leitura e retry a estranho e editor revogado", async () => {
    const { owner, editor, outsider, listId, linkId, storageId } =
      await setup();
    const intakeId = await editor.mutation(api.audio.startIntake, {
      listId,
      storageId,
    });
    await expect(
      outsider.mutation(api.audio.processAudio, { intakeId }),
    ).rejects.toThrow("Sem permissão");
    await expect(
      outsider.query(api.audio.getIntake, { intakeId }),
    ).rejects.toThrow("Sem permissão");
    await owner.mutation(api.links.remove, { linkId });
    await expect(
      editor.mutation(api.audio.processAudio, { intakeId }),
    ).rejects.toThrow("Sem permissão");
  });
  it("revalida a permissão antes de executar o worker agendado", async () => {
    const { t, owner, editor, listId, linkId, storageId } = await setup();
    const intakeId = await editor.mutation(api.audio.startIntake, {
      listId,
      storageId,
    });
    await owner.mutation(api.links.remove, { linkId });
    expect(
      await t.mutation(internal.audio.beginProcessing, {
        intakeId,
        attempt: 1,
      }),
    ).toBeNull();
    expect((await owner.query(api.audio.getIntake, { intakeId }))?.status).toBe(
      "failed",
    );
    expect(await t.run((ctx) => ctx.storage.get(storageId))).toBeNull();
  });
  it("ignora resultados atrasados após timeout e permite uma nova tentativa", async () => {
    const { t, owner, listId, storageId } = await setup();
    const intakeId = await owner.mutation(api.audio.startIntake, {
      listId,
      storageId,
    });
    await t.mutation(internal.audio.beginProcessing, { intakeId, attempt: 1 });
    await t.mutation(internal.audio.expireProcessing, { intakeId, attempt: 1 });
    await owner.mutation(api.audio.processAudio, { intakeId });
    expect(
      await t.mutation(internal.audio.setTranscript, {
        intakeId,
        attempt: 1,
        transcript: "atrasado",
      }),
    ).toBe(false);
    expect(
      (await owner.query(api.audio.getIntake, { intakeId }))?.attempt,
    ).toBe(2);
  });
  it("descartar apaga áudio e impede o worker de recriar a revisão", async () => {
    const { t, owner, listId, storageId } = await setup();
    const intakeId = await owner.mutation(api.audio.startIntake, {
      listId,
      storageId,
    });
    await t.mutation(internal.audio.beginProcessing, { intakeId, attempt: 1 });
    await owner.mutation(api.audio.discardIntake, { intakeId });
    expect(await t.run((ctx) => ctx.storage.get(storageId))).toBeNull();
    expect(
      await t.mutation(internal.audio.setTranscript, {
        intakeId,
        attempt: 1,
        transcript: "leite",
      }),
    ).toBe(false);
  });
  it("expira o áudio com falha e orienta uma nova gravação", async () => {
    const { t, owner, listId, storageId } = await setup();
    const intakeId = await owner.mutation(api.audio.startIntake, {
      listId,
      storageId,
    });
    await t.mutation(internal.audio.cleanupAudio, { intakeId });
    expect(await t.run((ctx) => ctx.storage.get(storageId))).toBeNull();
    await expect(
      owner.mutation(api.audio.processAudio, { intakeId }),
    ).rejects.toThrow("Áudio expirou");
  });
  it("bloqueia uploads e intakes com voz desligada", async () => {
    const { owner, listId, storageId } = await setup();
    vi.stubEnv("VOICE_DISABLED", "1");
    expect((await owner.query(api.audio.voiceStatus)).enabled).toBe(false);
    await expect(
      owner.mutation(api.audio.generateUploadUrl, { listId }),
    ).rejects.toThrow("desligada");
    await expect(
      owner.mutation(api.audio.startIntake, { listId, storageId }),
    ).rejects.toThrow("desligada");
  });
  it("processa no servidor sem segunda chamada do app e preserva a revisão obrigatória", async () => {
    const { t, owner, listId, storageId } = await setup();
    vi.stubEnv("GEMINI_API_KEY", "test-gemini");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          RecognitionStatus: "Success",
          DisplayText: "dois leites",
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      items: [
                        {
                          raw: "dois leites",
                          name: "Leite",
                          quantity: 2,
                          unit: "un",
                          categoryId: "invalid",
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const intakeId = await owner.mutation(api.audio.startIntake, {
      listId,
      storageId,
    });
    await vi.advanceTimersByTimeAsync(0);
    await t.finishInProgressScheduledFunctions();
    const intake = await owner.query(api.audio.getIntake, { intakeId });
    expect(intake?.status).toBe("done");
    expect(intake?.draftItems?.[0].resolvedBy).toBe("fallback");
    expect((await owner.query(api.lists.get, { listId })).items).toHaveLength(
      0,
    );
    expect(await t.run((ctx) => ctx.storage.get(storageId))).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("catálogo, quantidades e compartilhamento", () => {
  it("não concede acesso com email não verificado e vincula depois da verificação", async () => {
    const { t, owner } = await setup();
    const unverified = t.withIdentity({
      subject: "novo",
      email: "novo@example.com",
      emailVerified: false,
    });
    await unverified.mutation(api.users.ensureMe);
    await owner.mutation(api.links.addEmail, { email: "novo@example.com" });
    expect(await unverified.query(api.lists.listLinked)).toHaveLength(0);
    const verified = t.withIdentity({
      subject: "novo",
      email: "novo@example.com",
      emailVerified: true,
    });
    await verified.mutation(api.users.ensureMe);
    expect(await verified.query(api.lists.listLinked)).toHaveLength(1);
    await unverified.mutation(api.users.ensureMe);
    expect(await unverified.query(api.lists.listLinked)).toHaveLength(0);
  });
  it("restringe catálogo ao dono e move os itens ao excluir uma categoria", async () => {
    const { owner, editor, listId } = await setup();
    const categoryId = await owner.mutation(api.categories.create, {
      name: "Congelados",
    });
    await editor.mutation(api.items.add, {
      listId,
      name: "Ervilha",
      categoryId,
    });
    await expect(
      editor.mutation(api.categories.remove, { categoryId }),
    ).rejects.toThrow("Sem permissão");
    await owner.mutation(api.categories.remove, { categoryId });
    const list = await editor.query(api.lists.get, { listId });
    expect(list.items[0].categoryId).toBe(
      list.categories.find((c) => c.isFallback)?._id,
    );
    await expect(
      owner.mutation(api.categories.remove, {
        categoryId: list.items[0].categoryId!,
      }),
    ).rejects.toThrow("fallback");
  });
  it("limpa quantidade/unidade ao editar e ignora quantidade inválida na revisão", async () => {
    const { t, owner, listId, storageId } = await setup();
    const itemId = await owner.mutation(api.items.add, {
      listId,
      name: "Arroz",
      quantity: 2,
      unit: "quilos",
    });
    expect((await owner.query(api.lists.get, { listId })).items[0].unit).toBe(
      "kg",
    );
    await owner.mutation(api.items.update, {
      itemId,
      quantity: null,
      unit: null,
    });
    expect(
      (await owner.query(api.lists.get, { listId })).items[0].quantity,
    ).toBeUndefined();
    expect(
      (await owner.query(api.lists.get, { listId })).items[0].unit,
    ).toBeUndefined();
    const intakeId = await owner.mutation(api.audio.startIntake, {
      listId,
      storageId,
    });
    await expect(
      owner.mutation(api.audio.commitItems, {
        intakeId,
        items: [{ name: "Leite" }],
      }),
    ).rejects.toThrow("Aguarde");
    await t.run((ctx) => ctx.db.patch(intakeId, { status: "done" }));
    await owner.mutation(api.audio.commitItems, {
      intakeId,
      items: [{ name: "Leite", quantity: -2, unit: "litros" }],
    });
    const milk = (await owner.query(api.lists.get, { listId })).items.find(
      (i) => i.name === "Leite",
    );
    expect(milk?.quantity).toBeUndefined();
    expect(milk?.unit).toBe("L");
    await expect(
      owner.mutation(api.audio.commitItems, {
        intakeId,
        items: [{ name: "Leite" }],
      }),
    ).rejects.toThrow("já foi gravada");
  });
  it("arquivar bloqueia acesso direto e edição", async () => {
    const { owner, editor, listId } = await setup();
    await owner.mutation(api.lists.archive, { listId });
    await expect(editor.query(api.lists.get, { listId })).rejects.toThrow(
      "arquivada",
    );
    await expect(
      editor.mutation(api.items.add, { listId, name: "Arroz" }),
    ).rejects.toThrow("arquivada");
  });
});

it("serializa a Azure entre listas diferentes e libera a fila após transcrever", async () => {
  const { t, owner, listId, storageId } = await setup();
  const secondListId = await owner.mutation(api.lists.create, {
    name: "Outra lista",
  });
  const secondStorageId = await t.run((ctx) =>
    ctx.storage.store(new Blob([wavFixture()])),
  );
  const first = await owner.mutation(api.audio.startIntake, {
    listId,
    storageId,
  });
  const second = await owner.mutation(api.audio.startIntake, {
    listId: secondListId,
    storageId: secondStorageId,
  });
  expect(
    await t.mutation(internal.audio.beginProcessing, {
      intakeId: first,
      attempt: 1,
    }),
  ).not.toBeNull();
  expect(
    await t.mutation(internal.audio.beginProcessing, {
      intakeId: second,
      attempt: 1,
    }),
  ).toBeNull();
  await t.mutation(internal.audio.setTranscript, {
    intakeId: first,
    attempt: 1,
    transcript: "leite",
  });
  expect(
    await t.mutation(internal.audio.beginProcessing, {
      intakeId: second,
      attempt: 1,
    }),
  ).not.toBeNull();
});
it("falha da Azure libera a fila; resultado atrasado não libera a tentativa seguinte", async () => {
  const { t, owner, listId, storageId } = await setup();
  const intakeId = await owner.mutation(api.audio.startIntake, {
    listId,
    storageId,
  });
  await t.mutation(internal.audio.beginProcessing, { intakeId, attempt: 1 });
  await t.mutation(internal.audio.failIntake, {
    intakeId,
    attempt: 1,
    error: "429",
  });
  expect(
    await t.run((ctx) => ctx.db.query("speechSlots").collect()),
  ).toHaveLength(0);
  await owner.mutation(api.audio.processAudio, { intakeId });
  await t.mutation(internal.audio.beginProcessing, { intakeId, attempt: 2 });
  await t.mutation(internal.audio.failIntake, {
    intakeId,
    attempt: 1,
    error: "atrasado",
  });
  expect(
    (await t.run((ctx) => ctx.db.query("speechSlots").collect()))[0].attempt,
  ).toBe(2);
});

it("recupera a vaga global quando um worker deixa de responder", async () => {
  const { t, owner, listId, storageId } = await setup();
  const otherStorage = await t.run((ctx) =>
    ctx.storage.store(new Blob([wavFixture()])),
  );
  const first = await owner.mutation(api.audio.startIntake, {
    listId,
    storageId,
  });
  const second = await owner.mutation(api.audio.startIntake, {
    listId,
    storageId: otherStorage,
  });
  await t.mutation(internal.audio.beginProcessing, {
    intakeId: first,
    attempt: 1,
  });
  expect(
    await t.mutation(internal.audio.beginProcessing, {
      intakeId: second,
      attempt: 1,
    }),
  ).toBeNull();
  vi.setSystemTime(Date.now() + 120_001);
  expect(
    await t.mutation(internal.audio.beginProcessing, {
      intakeId: second,
      attempt: 1,
    }),
  ).not.toBeNull();
  await t.mutation(internal.audio.failIntake, {
    intakeId: first,
    attempt: 1,
    error: "tarde",
  });
  expect(
    (await t.run((ctx) => ctx.db.query("speechSlots").collect()))[0].intakeId,
  ).toBe(second);
});

it("isola o dicionário por dono e bloqueia edição e exclusão por outras contas", async () => {
  const { owner, outsider, editor, listId, t } = await setup();
  const id = await owner.mutation(api.productAliases.save, {
    alias: "Bob",
    product: "leite fermentado",
  });
  await editor.mutation(api.productAliases.save, {
    alias: "Bob",
    product: "iogurte",
  });
  expect(await outsider.query(api.productAliases.listMine)).toEqual([]);
  await expect(
    outsider.mutation(api.productAliases.save, {
      id,
      alias: "Bob",
      product: "outro",
    }),
  ).rejects.toThrow("Sem permissão");
  await expect(
    editor.mutation(api.productAliases.remove, { id }),
  ).rejects.toThrow("Sem permissão");
  await expect(
    owner.mutation(api.productAliases.save, {
      alias: " BOB ",
      product: "outro",
    }),
  ).rejects.toThrow("já existe");
  expect(
    (await t.query(internal.classify.loadContext, { listId })).aliases,
  ).toEqual([{ alias: "Bob", product: "leite fermentado" }]);
  await owner.mutation(api.productAliases.save, {
    id,
    alias: "Bob",
    product: "leite fermentado light",
  });
  expect((await owner.query(api.productAliases.listMine))[0].product).toBe(
    "leite fermentado light",
  );
  await owner.mutation(api.productAliases.remove, { id });
  expect(await owner.query(api.productAliases.listMine)).toEqual([]);
});

it("aplica o de-para antes da classificação de voz e preserva quantidade", async () => {
  const { owner, listId, t } = await setup();
  await owner.mutation(api.productAliases.save, {
    alias: "Bob",
    product: "leite fermentado",
  });
  vi.stubEnv("LLM_PROVIDER", "gpt");
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  const context = await t.query(internal.classify.loadContext, { listId });
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              items: [
                {
                  name: "Leite fermentado",
                  quantity: 2,
                  unit: "un",
                  categoryId: context.categories[0]._id,
                },
              ],
            }),
          },
        },
      ],
    }),
  );
  vi.stubGlobal("fetch", fetch);
  const items = await t.action(internal.classify.classify, {
    listId,
    transcript: "dois Bob",
  });
  const request = JSON.parse(fetch.mock.calls[0][1].body);
  expect(
    request.messages.find(
      (message: { role: string }) => message.role === "user",
    ).content,
  ).toBe("dois leite fermentado");
  expect(items[0]).toMatchObject({ name: "Leite fermentado", quantity: 2 });
});

it("histórico é privado; restaurar reabre a lista e repetir cria itens sem reutilizar IDs", async () => {
  const { owner, editor, outsider, listId } = await setup();
  const itemId = await owner.mutation(api.items.add, {
    listId,
    name: "Leite",
    quantity: 2,
    unit: "L",
  });
  await owner.mutation(api.lists.archive, { listId });
  expect(
    (await owner.query(api.lists.history)).map((row) => row._id),
  ).toContain(listId);
  expect(await editor.query(api.lists.history)).toEqual([]);
  for (const client of [editor, outsider]) {
    await expect(
      client.query(api.lists.historyDetail, { listId }),
    ).rejects.toThrow("Sem permissão");
    await expect(
      client.mutation(api.lists.restore, { listId }),
    ).rejects.toThrow("Sem permissão");
    await expect(
      client.mutation(api.lists.duplicate, { listId, name: "Cópia" }),
    ).rejects.toThrow("Sem permissão");
  }
  const copyId = await owner.mutation(api.lists.duplicate, {
    listId,
    name: "Nova compra",
  });
  const copy = await owner.query(api.lists.get, { listId: copyId });
  expect(copy.items[0]).toMatchObject({
    name: "Leite",
    quantity: 2,
    unit: "L",
  });
  expect(copy.items[0]._id).not.toBe(itemId);
  expect(copy.list.archivedAt).toBeUndefined();
  await owner.mutation(api.lists.restore, { listId });
  expect(await owner.query(api.lists.history)).toEqual([]);
  expect((await editor.query(api.lists.get, { listId })).items[0]._id).toBe(
    itemId,
  );
});

it("reordena dentro da categoria, inclusive com ranks iguais, e nega estranhos", async () => {
  const { owner, editor, outsider, listId } = await setup();
  const a = await owner.mutation(api.items.add, { listId, name: "A" });
  const b = await owner.mutation(api.items.add, { listId, name: "B" });
  await editor.mutation(api.items.move, { itemId: b, direction: "up" });
  expect(
    (await owner.query(api.lists.get, { listId })).items.map((row) => row._id),
  ).toEqual([b, a]);
  await owner.mutation(api.items.move, { itemId: b, direction: "up" });
  expect(
    (await owner.query(api.lists.get, { listId })).items.map((row) => row._id),
  ).toEqual([b, a]);
  await expect(
    outsider.mutation(api.items.move, { itemId: a, direction: "up" }),
  ).rejects.toThrow("Sem permissão");
});

it("frequentes contam listas distintas e excluem itens já presentes", async () => {
  const { owner, outsider, listId } = await setup();
  for (let i = 0; i < 2; i++) {
    const previous = await owner.mutation(api.lists.create, {
      name: "Anterior",
    });
    await owner.mutation(api.items.add, {
      listId: previous,
      name: "Leite",
      quantity: 2,
    });
    await owner.mutation(api.items.add, {
      listId: previous,
      name: "LEITE",
      quantity: 2,
    });
    await owner.mutation(api.lists.archive, { listId: previous });
  }
  expect(await owner.query(api.frequents.suggest, { listId })).toMatchObject([
    { name: "Leite", count: 2 },
  ]);
  await expect(
    outsider.query(api.frequents.suggest, { listId }),
  ).rejects.toThrow("Sem permissão");
  await owner.mutation(api.items.add, { listId, name: "leite" });
  expect(await owner.query(api.frequents.suggest, { listId })).toEqual([]);
});

it("limpeza remove apenas uploads antigos sem intake, preservando uploads recentes e referenciados", async () => {
  const { t, owner, listId, storageId } = await setup();
  await owner.mutation(api.audio.startIntake, { listId, storageId });
  const orphan = await t.run((ctx) => ctx.storage.store(new Blob(["orphan"])));
  vi.setSystemTime(Date.now() + 25 * 60 * 60 * 1000);
  const recent = await t.run((ctx) => ctx.storage.store(new Blob(["recent"])));
  expect(await t.mutation(internal.storageCleanup.sweep, {})).toBe(1);
  await t.run(async (ctx) => {
    expect(await ctx.db.system.get(orphan)).toBeNull();
    expect(await ctx.db.system.get(recent)).not.toBeNull();
    expect(await ctx.db.system.get(storageId)).not.toBeNull();
  });
});

it("move itens sem categoria junto com Outros e não muda categorias diferentes", async () => {
  const { owner, listId } = await setup();
  const categories = await owner.query(api.categories.listMine);
  const fallback = categories.find((c) => c.isFallback)!;
  const other = categories.find((c) => !c.isFallback)!;
  const a = await owner.mutation(api.items.add, {
    listId,
    name: "A",
    categoryId: fallback._id,
  });
  const b = await owner.mutation(api.items.add, { listId, name: "B" });
  const c = await owner.mutation(api.items.add, {
    listId,
    name: "C",
    categoryId: other._id,
  });
  await owner.mutation(api.items.move, { itemId: b, direction: "up" });
  const items = (await owner.query(api.lists.get, { listId })).items;
  expect(items.filter((i) => i._id !== c).map((i) => i._id)).toEqual([b, a]);
  expect(items.find((i) => i._id === c)?.categoryId).toBe(other._id);
});
