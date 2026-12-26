import type { ActionType, ChatbotNode } from "./types";

export interface EditableChatbotNode extends ChatbotNode {
  /** Immutable internal UI key so clearing or renaming `id` never collapses/breaks the editor */
  clientKey: string;
  /** Original Firestore document ID when loaded (null for unsaved brand-new steps) */
  persistedId: string | null;
  /** Friendly display title optional helper (also stored cleanly or derived from id) */
  title?: string;
}

export type ChatbotStepTemplateId =
  | "menu_options"
  | "info_reply"
  | "ask_user_input"
  | "blank";

export interface ChatbotStepTemplate {
  id: ChatbotStepTemplateId;
  label: string;
  shortDesc: string;
  defaultTitle: string;
  defaultMessage: string;
  isUserInput: boolean;
  defaultOptions: { text: string; next: string; action?: ActionType }[];
}

export const CHATBOT_STEP_TEMPLATES: ChatbotStepTemplate[] = [
  {
    id: "menu_options",
    label: "Pregunta con botones",
    shortDesc: "El bot hace una pregunta y el cliente toca una opción.",
    defaultTitle: "Nuevo menú",
    defaultMessage: "¡Hola! Elegí una de estas opciones para continuar:",
    isUserInput: false,
    defaultOptions: [
      { text: "Ver opciones disponibles", next: "inicio" },
      { text: "Volver al inicio", next: "inicio" },
    ],
  },
  {
    id: "info_reply",
    label: "Respuesta informativa",
    shortDesc: "Ideal para horarios, formas de pago, requisitos o direcciones.",
    defaultTitle: "Información útil",
    defaultMessage: "Acá podés escribir toda la información que necesita el cliente.",
    isUserInput: false,
    defaultOptions: [{ text: "Volver al menú principal", next: "inicio" }],
  },
  {
    id: "ask_user_input",
    label: "Pedir un dato al cliente",
    shortDesc: "El bot espera que el cliente escriba (ej. DNI o nombre de un viaje).",
    defaultTitle: "Pedir dato",
    defaultMessage: "Por favor, escribí el dato que necesitás consultar:",
    isUserInput: true,
    defaultOptions: [{ text: "Cancelar y volver", next: "inicio" }],
  },
  {
    id: "blank",
    label: "Paso en blanco",
    shortDesc: "Empezá desde cero con total libertad.",
    defaultTitle: "Nuevo paso",
    defaultMessage: "",
    isUserInput: false,
    defaultOptions: [],
  },
];

let clientKeyCounter = 0;

export function createClientKey(prefix = "step"): string {
  clientKeyCounter += 1;
  return `${prefix}_${Date.now()}_${clientKeyCounter}`;
}

export function slugifyStepId(raw: string): string {
  const normalized = (raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return normalized || "nuevo_paso";
}

export function formatStepDisplayName(node: Pick<EditableChatbotNode, "id" | "title">): string {
  if (node.title && node.title.trim().length > 0) {
    return node.title.trim();
  }
  const cleanId = (node.id || "").trim();
  if (!cleanId) {
    return "Paso sin nombre";
  }
  const spaced = cleanId.replace(/[_-]+/g, " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function generateUniqueStepId(baseLabel: string, existingIds: Iterable<string>): string {
  const used = new Set(Array.from(existingIds, (s) => (s || "").trim().toLowerCase()));
  const base = slugifyStepId(baseLabel);
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}_${n}`)) {
    n += 1;
  }
  return `${base}_${n}`;
}

export function hydrateEditableNodes(rawNodes: ChatbotNode[]): EditableChatbotNode[] {
  const sorted = [...rawNodes].sort((a, b) => {
    if (a.id === "inicio") return -1;
    if (b.id === "inicio") return 1;
    return a.id.localeCompare(b.id);
  });

  return sorted.map((node, index) => ({
    ...node,
    options: Array.isArray(node.options) ? node.options : [],
    position: node.position || {
      x: 40 + (index % 3) * 280,
      y: 40 + Math.floor(index / 3) * 170,
    },
    clientKey: createClientKey("persisted"),
    persistedId: node.id,
    title: (node as EditableChatbotNode).title || undefined,
  }));
}

export function createNodeFromTemplate(input: {
  templateId: ChatbotStepTemplateId;
  customTitle?: string;
  customMessage?: string;
  existingNodes: EditableChatbotNode[];
  nearPosition?: { x: number; y: number };
}): EditableChatbotNode {
  const template =
    CHATBOT_STEP_TEMPLATES.find((t) => t.id === input.templateId) || CHATBOT_STEP_TEMPLATES[0];

  const title = (input.customTitle ?? "").trim() || template.defaultTitle;
  const id = generateUniqueStepId(
    title,
    input.existingNodes.map((n) => n.id)
  );

  const index = input.existingNodes.length;
  const position = input.nearPosition
    ? { x: input.nearPosition.x + 280, y: input.nearPosition.y + 40 }
    : { x: 40 + (index % 3) * 280, y: 40 + Math.floor(index / 3) * 170 };

  return {
    clientKey: createClientKey("draft"),
    persistedId: null,
    id,
    title,
    message:
      input.customMessage !== undefined ? input.customMessage : template.defaultMessage,
    isUserInput: template.isUserInput,
    options: template.defaultOptions.map((o) => ({ ...o })),
    position,
  };
}

export function updateNodeByClientKey<K extends keyof EditableChatbotNode>(
  nodes: EditableChatbotNode[],
  clientKey: string,
  field: K,
  value: EditableChatbotNode[K]
): EditableChatbotNode[] {
  return nodes.map((node) =>
    node.clientKey === clientKey ? { ...node, [field]: value } : node
  );
}

export function createLinkedChildStep(input: {
  nodes: EditableChatbotNode[];
  parentClientKey: string;
  optionIndex: number;
  templateId?: ChatbotStepTemplateId;
}): {
  nodes: EditableChatbotNode[];
  createdNode: EditableChatbotNode;
} | null {
  const parent = input.nodes.find((n) => n.clientKey === input.parentClientKey);
  if (!parent || !parent.options[input.optionIndex]) return null;

  const option = parent.options[input.optionIndex];
  const inferredTitle = (option.text || "").trim() || "Siguiente paso";
  const createdNode = createNodeFromTemplate({
    templateId: input.templateId || "info_reply",
    customTitle: inferredTitle,
    customMessage: `Respuesta para "${inferredTitle}". Editá este texto con lo que querés que responda el bot.`,
    existingNodes: input.nodes,
    nearPosition: parent.position,
  });

  const nextNodes = input.nodes.map((node) => {
    if (node.clientKey !== input.parentClientKey) return node;
    const updatedOptions = node.options.map((opt, idx) =>
      idx === input.optionIndex ? { ...opt, next: createdNode.id } : opt
    );
    return { ...node, options: updatedOptions };
  });

  return {
    nodes: [...nextNodes, createdNode],
    createdNode,
  };
}

export function validateNodeForSave(
  node: EditableChatbotNode,
  allNodes: EditableChatbotNode[]
): { valid: true; normalizedId: string } | { valid: false; error: string } {
  const trimmedId = (node.id || "").trim();
  if (!trimmedId) {
    return {
      valid: false,
      error: "Escribí un nombre o identificador para este paso antes de guardar.",
    };
  }
  if (trimmedId.includes("/")) {
    return {
      valid: false,
      error: "El identificador no puede contener barras (/).",
    };
  }
  const duplicate = allNodes.find(
    (other) =>
      other.clientKey !== node.clientKey &&
      (other.id || "").trim().toLowerCase() === trimmedId.toLowerCase()
  );
  if (duplicate) {
    return {
      valid: false,
      error: `Ya existe otro paso con el identificador "${trimmedId}". Elegí uno distinto.`,
    };
  }
  return { valid: true, normalizedId: trimmedId };
}

export function findBrokenLinksForNode(
  node: EditableChatbotNode,
  allNodes: EditableChatbotNode[]
): { optionIndex: number; text: string; targetId: string }[] {
  const validIds = new Set(allNodes.map((n) => (n.id || "").trim()).filter(Boolean));
  const broken: { optionIndex: number; text: string; targetId: string }[] = [];

  (node.options || []).forEach((opt, index) => {
    const target = (opt.next || "").trim();
    if (target && !validIds.has(target)) {
      broken.push({
        optionIndex: index,
        text: opt.text || `Opción ${index + 1}`,
        targetId: target,
      });
    }
  });

  return broken;
}
