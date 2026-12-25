// The People menu for the app's left sidebar (`ctx.sdk.workspaces.setSidebar`):
// All people, then the saved lists. Pure; PeopleNavRail keeps the state and the
// handlers, and draws its own column only where the host shows no sidebar.
import type { SidebarItem, SidebarModel, SidebarTone } from "@rightplace/applet-sdk/v2";
import type { PeopleList } from "../types.js";
import { LIST_ICON_MAP } from "./listIconData.js";

export const PEOPLE_BLOCK = "people";
export const LISTS_BLOCK = "lists";
export const LISTS_SECTION = "people-lists";
export const NEW_LIST_ACTION = "new-list";

export interface PeopleSidebarInput {
  view: string;
  lists: PeopleList[];
  peopleCount: number;
  canEdit: boolean;
}

/** The host draws an icon in one of its own tones, not in any colour: the nearest hue is used. */
export function toneOfColor(color: string | null | undefined): SidebarTone {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color ?? "");
  if (!match) return "default";
  const [r, g, b] = match.slice(1).map((part) => parseInt(part, 16) / 255);
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  if (max === 0 || range / max < 0.35) return range / (max || 1) < 0.2 || b >= max ? "muted" : "red";
  const hue = 60 * (max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4);
  if (hue < 20 || hue >= 310) return "red";
  if (hue < 65) return "amber";
  if (hue < 180) return "green";
  if (hue < 230) return "blue";
  if (hue < 250) return "indigo";
  return "violet";
}

function listItem(list: PeopleList): SidebarItem {
  return {
    id: `list:${list.id}`,
    label: list.name,
    icon: (list.icon && LIST_ICON_MAP[list.icon]?.displayName) || "List",
    ...(list.color ? { iconTone: toneOfColor(list.color) } : {}),
    trailing: String(list.memberIds.length),
  };
}

/** Row ids are the page's own view ids (`all`, `list:<id>`). */
export function buildPeopleSidebarModel(input: PeopleSidebarInput): SidebarModel {
  return {
    body: [
      {
        type: "list",
        id: PEOPLE_BLOCK,
        selected: input.view === "all" ? ["all"] : [],
        items: [{
          id: "all",
          label: "All people",
          icon: "UsersRound",
          ...(input.peopleCount > 0 ? { trailing: String(input.peopleCount) } : {}),
        }],
      },
      {
        type: "section",
        id: LISTS_SECTION,
        label: "People List",
        emptyText: "No lists yet.",
        actions: [{ type: "button", id: NEW_LIST_ACTION, icon: "Plus", label: "New List", disabled: !input.canEdit }],
        content: {
          type: "list",
          id: LISTS_BLOCK,
          selected: input.view.startsWith("list:") ? [input.view] : [],
          items: input.lists.map(listItem),
        },
      },
    ],
  };
}
