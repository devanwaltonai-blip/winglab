import {
  block,
  countBlocks,
  editBlocks,
  newWorkspace,
  uid,
  type Block,
  type BlockType,
  type Project,
  type WorkspaceLayout,
  type StackPosition,
} from "./project";
import { spec } from "./catalog";

export interface EditorState {
  blocks: Block[];
  workspace: WorkspaceLayout;
}
export interface SnapTarget {
  stack: string;
  parent: string;
  otherwise: boolean;
  index: number;
}
export interface BlockLocation extends SnapTarget {
  list: Block[];
  depth: number;
}
export type Placement = { target: SnapTarget } | { position: StackPosition };
export const editorState = (
  p: Pick<Project, "blocks" | "workspace">,
): EditorState => ({
  blocks: p.blocks,
  workspace: p.workspace ?? newWorkspace(),
});
export const allStacks = (state: EditorState) => [
  { id: "run", ...state.workspace.run, blocks: state.blocks },
  ...state.workspace.stacks,
];
export const workspaceCount = (state: EditorState) =>
  allStacks(state).reduce((total, s) => total + countBlocks(s.blocks), 0);
export const boundedPosition = (p: StackPosition): StackPosition => ({
  x: Math.max(16, Math.min(6000, Math.round(p.x))),
  y: Math.max(16, Math.min(6000, Math.round(p.y))),
});
export function locateBlock(
  state: EditorState,
  id: string,
): BlockLocation | undefined {
  function find(
    list: Block[],
    stack: string,
    parent = "",
    otherwise = false,
    depth = 0,
  ): BlockLocation | undefined {
    for (let index = 0; index < list.length; index++) {
      const b = list[index];
      if (b.id === id) return { stack, parent, otherwise, index, list, depth };
      const nested =
        find(b.children, stack, b.id, false, depth + 1) ??
        find(b.otherwise ?? [], stack, b.id, true, depth + 1);
      if (nested) return nested;
    }
  }
  for (const s of allStacks(state)) {
    const found = find(s.blocks, s.id);
    if (found) return found;
  }
}
function replaceList(
  state: EditorState,
  location: SnapTarget,
  edit: (list: Block[]) => Block[],
): EditorState {
  const update = (list: Block[]) =>
    location.parent
      ? editBlocks(list, location.parent, (b) => ({
          ...b,
          [location.otherwise ? "otherwise" : "children"]: edit(
            location.otherwise ? (b.otherwise ?? []) : b.children,
          ),
        }))
      : edit(list);
  return location.stack === "run"
    ? { ...state, blocks: update(state.blocks) }
    : {
        ...state,
        workspace: {
          ...state.workspace,
          stacks: state.workspace.stacks.map((s) =>
            s.id === location.stack ? { ...s, blocks: update(s.blocks) } : s,
          ),
        },
      };
}
export function changeBlock(
  state: EditorState,
  id: string,
  edit: (b: Block) => Block | null,
): EditorState {
  const location = locateBlock(state, id);
  if (!location) return state;
  return clean(
    replaceList(state, location, (list) => editBlocks(list, id, edit)),
  );
}
function clean(state: EditorState): EditorState {
  return {
    ...state,
    workspace: {
      ...state.workspace,
      stacks: state.workspace.stacks.filter((s) => s.blocks.length),
    },
  };
}
function height(b: Block): number {
  return Math.max(
    0,
    ...[...b.children, ...(b.otherwise ?? [])].map(
      (child) => height(child) + 1,
    ),
  );
}
export function canSnap(
  state: EditorState,
  items: Block[],
  target: SnapTarget,
): boolean {
  const root = allStacks(state).find((s) => s.id === target.stack);
  if (!root || !Number.isInteger(target.index) || target.index < 0)
    return false;
  const parent = target.parent ? locateBlock(state, target.parent) : undefined;
  if (target.parent && (!parent || parent.stack !== target.stack)) return false;
  const parentBlock = parent?.list[parent.index];
  if (
    parentBlock &&
    (!spec(parentBlock.type).container ||
      (target.otherwise && !spec(parentBlock.type).otherwise))
  )
    return false;
  const targetList = parentBlock
    ? target.otherwise
      ? (parentBlock.otherwise ?? [])
      : parentBlock.children
    : root.blocks;
  if (target.index > targetList.length) return false;
  const containsParent = (b: Block): boolean =>
    b.id === target.parent ||
    [...b.children, ...(b.otherwise ?? [])].some(containsParent);
  return (
    !items.some(containsParent) &&
    (parent ? parent.depth + 1 : 0) + Math.max(0, ...items.map(height)) <= 3
  );
}
export function moveTail(
  state: EditorState,
  id: string,
  placement: Placement,
): EditorState {
  const from = locateBlock(state, id);
  if (!from) return state;
  const items = from.list.slice(from.index);
  if ("target" in placement) {
    const to = placement.target;
    if (!canSnap(state, items, to)) return state;
    if (
      to.stack === from.stack &&
      to.parent === from.parent &&
      to.otherwise === from.otherwise &&
      to.index >= from.index
    )
      return state;
  } else if (!from.parent && from.index === 0 && from.stack !== "run") {
    return moveStack(state, from.stack, placement.position);
  }
  let next = replaceList(state, from, (list) => list.slice(0, from.index));
  if ("target" in placement) {
    next = replaceList(next, placement.target, (list) => [
      ...list.slice(0, placement.target.index),
      ...items,
      ...list.slice(placement.target.index),
    ]);
  } else {
    next = {
      ...next,
      workspace: {
        ...next.workspace,
        stacks: [
          ...next.workspace.stacks,
          { id: uid(), ...boundedPosition(placement.position), blocks: items },
        ],
      },
    };
  }
  return clean(next);
}
export function moveStack(
  state: EditorState,
  id: string,
  position: StackPosition,
): EditorState {
  const p = boundedPosition(position);
  return {
    ...state,
    workspace: {
      ...state.workspace,
      run: id === "run" ? p : state.workspace.run,
      stacks: state.workspace.stacks.map((s) =>
        s.id === id ? { ...s, ...p } : s,
      ),
    },
  };
}
export function insertBlock(
  state: EditorState,
  type: BlockType,
  classId: string,
  placement: Placement,
): EditorState {
  if (workspaceCount(state) >= 120) return state;
  const item = block(
    type,
    spec(type).condition === "custom" ? { label: classId } : {},
  );
  if ("target" in placement) {
    if (!canSnap(state, [item], placement.target)) return state;
    return replaceList(state, placement.target, (list) => [
      ...list.slice(0, placement.target.index),
      item,
      ...list.slice(placement.target.index),
    ]);
  }
  return {
    ...state,
    workspace: {
      ...state.workspace,
      stacks: [
        ...state.workspace.stacks,
        { id: uid(), ...boundedPosition(placement.position), blocks: [item] },
      ],
    },
  };
}
export function reorderBlock(
  state: EditorState,
  id: string,
  offset: number,
): EditorState {
  const from = locateBlock(state, id);
  if (
    !from ||
    from.index + offset < 0 ||
    from.index + offset >= from.list.length
  )
    return state;
  return replaceList(state, from, (list) => {
    const next = [...list];
    [next[from.index], next[from.index + offset]] = [
      next[from.index + offset],
      next[from.index],
    ];
    return next;
  });
}
