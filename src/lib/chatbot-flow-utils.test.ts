import test from "node:test";
import assert from "node:assert/strict";
import {
  createLinkedChildStep,
  createNodeFromTemplate,
  findBrokenLinksForNode,
  formatStepDisplayName,
  generateUniqueStepId,
  hydrateEditableNodes,
  slugifyStepId,
  updateNodeByClientKey,
  validateNodeForSave,
} from "./chatbot-flow-utils";

test("clearing a step ID to empty string preserves clientKey so the step remains editable and deletable", () => {
  const initial = hydrateEditableNodes([
    {
      id: "inicio",
      message: "Hola",
      options: [{ text: "Ver viajes", next: "viajes" }],
    },
  ]);

  const draft = createNodeFromTemplate({
    templateId: "info_reply",
    customTitle: "Formas de pago",
    existingNodes: initial,
  });

  assert.equal(draft.id, "formas_de_pago");
  const list = [...initial, draft];

  const afterClearId = updateNodeByClientKey(list, draft.clientKey, "id", "");
  const afterClearTitle = updateNodeByClientKey(afterClearId, draft.clientKey, "title", "");

  const stillThere = afterClearTitle.find((n) => n.clientKey === draft.clientKey);
  assert.ok(stillThere, "Node must remain addressable by clientKey even when id and title are empty");
  assert.equal(stillThere.id, "");
  assert.equal(formatStepDisplayName(stillThere), "Paso sin nombre");

  const validation = validateNodeForSave(stillThere, afterClearTitle);
  assert.equal(validation.valid, false);

  const restored = updateNodeByClientKey(afterClearTitle, draft.clientKey, "id", "pagos_y_senas");
  const restoredNode = restored.find((n) => n.clientKey === draft.clientKey)!;
  assert.equal(validateNodeForSave(restoredNode, restored).valid, true);
});

test("slugifyStepId and generateUniqueStepId handle Spanish accents and collisions", () => {
  assert.equal(slugifyStepId("Formas de pago y señas!"), "formas_de_pago_y_senas");
  assert.equal(slugifyStepId("   "), "nuevo_paso");
  assert.equal(
    generateUniqueStepId("Formas de pago", ["inicio", "formas_de_pago", "formas_de_pago_2"]),
    "formas_de_pago_3"
  );
});

test("createLinkedChildStep creates a connected step and links the parent button automatically", () => {
  const nodes = hydrateEditableNodes([
    {
      id: "inicio",
      message: "¡Hola! ¿Cómo te ayudo?",
      options: [{ text: "Medios de pago", next: "" }],
      position: { x: 40, y: 40 },
    },
  ]);

  const res = createLinkedChildStep({
    nodes,
    parentClientKey: nodes[0].clientKey,
    optionIndex: 0,
  });

  assert.ok(res);
  assert.equal(res.nodes.length, 2);
  assert.equal(res.createdNode.id, "medios_de_pago");
  assert.equal(res.nodes[0].options[0].next, "medios_de_pago");
  assert.equal(findBrokenLinksForNode(res.nodes[0], res.nodes).length, 0);
});

test("findBrokenLinksForNode detects missing target step IDs accurately", () => {
  const nodes = hydrateEditableNodes([
    {
      id: "inicio",
      message: "Hola",
      options: [
        { text: "Ir a pagos", next: "pagos_inexistente" },
        { text: "Volver", next: "inicio" },
      ],
    },
  ]);

  const broken = findBrokenLinksForNode(nodes[0], nodes);
  assert.equal(broken.length, 1);
  assert.equal(broken[0].targetId, "pagos_inexistente");
});
