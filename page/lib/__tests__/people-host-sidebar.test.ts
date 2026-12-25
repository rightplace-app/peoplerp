import { describe, expect, it } from "vitest";
import { buildPeopleSidebarModel, toneOfColor } from "../people-host-sidebar.js";
import { COLOR_PRESETS } from "../listIconData.js";

const list = { id: "a", name: "Clients", icon: "rocket", color: "#3b82f6", memberIds: ["1", "2"], createdAt: 0, updatedAt: 0 };

describe("People host sidebar", () => {
  it("shows All people and the saved lists, with the open one selected", () => {
    const model = buildPeopleSidebarModel({ view: "list:a", lists: [list], peopleCount: 7, canEdit: true });
    expect(model.body).toEqual([
      { type: "list", id: "people", selected: [], items: [{ id: "all", label: "All people", icon: "UsersRound", trailing: "7" }] },
      {
        type: "section", id: "people-lists", label: "People List", emptyText: "No lists yet.",
        actions: [{ type: "button", id: "new-list", icon: "Plus", label: "New List", disabled: false }],
        content: {
          type: "list", id: "lists", selected: ["list:a"],
          items: [{ id: "list:a", label: "Clients", icon: "Rocket", iconTone: "blue", trailing: "2" }],
        },
      },
    ]);
  });

  it("gives every list colour a tone, greys muted", () => {
    expect(toneOfColor(null)).toBe("default");
    expect(["#ef4444", "#f59e0b", "#22c55e", "#0ea5e9", "#a855f7", "#64748b"].map(toneOfColor))
      .toEqual(["red", "amber", "green", "blue", "violet", "muted"]);
    for (const color of COLOR_PRESETS) expect(toneOfColor(color)).not.toBe("default");
  });
});
