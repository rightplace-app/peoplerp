import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { List, Pencil, Plus, Trash2, UsersRound } from "lucide-react";
import { ContextMenu, ResizeHandle, useResize, type ContextMenuItem, type ContextMenuState } from "@rightplace/ui";
import { useAppletUiState, useSidebarHost, type SidebarAction, type SidebarHostMenuPresenter } from "@rightplace/applet-sdk/v2";
import { useAppletCtx } from "../compat/appletCtx.js";
import type { PeopleList } from "../types.js";
import { ListIcon } from "./ListPick.js";
import { buildPeopleSidebarModel, LISTS_SECTION, NEW_LIST_ACTION } from "../lib/people-host-sidebar.js";

const DEFAULT_WIDTH = 220;
const MIN_WIDTH = 160;
const MAX_WIDTH = 400;
const KEYBOARD_STEP = 16;

interface PeopleNavRailProps {
  view: string;
  lists: PeopleList[];
  peopleCount: number;
  canEdit: boolean;
  onSelectView: (view: string) => void;
  onCreateList: () => void;
  onEditList: (list: PeopleList) => void;
  onDeleteList: (list: PeopleList) => void;
}

function NavItem(props: {
  icon: typeof List;
  label: string;
  active: boolean;
  count?: number;
  onClick: () => void;
  onContextMenu?: (event: React.MouseEvent) => void;
  color?: string | null;
}) {
  const Icon = props.icon;
  return (
    <button
      type="button"
      onClick={props.onClick}
      onContextMenu={props.onContextMenu}
      className={`comp-people-nav__item flex w-full items-center gap-2 rounded-lg p-1.5 text-left ${
        props.active ? "comp-people-nav__item--active bg-foreground/5" : "hover:bg-foreground/5"
      }`}
    >
      <span className="comp-people-nav__icon flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-foreground/10 bg-foreground/[0.06]">
        <Icon size={14} className={props.color ? "" : "opacity-70"} style={props.color ? { color: props.color } : undefined} />
      </span>
      <span className="comp-people-nav__label min-w-0 flex-1 truncate">{props.label}</span>
      {props.count !== undefined && props.count > 0 && (
        <span className="comp-people-nav__count shrink-0 pr-1 opacity-70">{props.count}</span>
      )}
    </button>
  );
}

/** The People menu: in the app's left sidebar, or as a column where the host shows none. */
export default function PeopleNavRail(props: PeopleNavRailProps) {
  const ctx = useAppletCtx();
  const { view, lists, peopleCount, canEdit, onSelectView, onCreateList } = props;
  const model = useMemo(
    () => buildPeopleSidebarModel({ view, lists, peopleCount, canEdit }),
    [view, lists, peopleCount, canEdit],
  );

  const listMenuItems = (list: PeopleList): ContextMenuItem[] => [
    { label: "Edit list", icon: Pencil, onAction: () => props.onEditList(list) },
    { label: "Delete", icon: Trash2, danger: true, onAction: () => props.onDeleteList(list) },
  ];

  const onSidebarAction = (action: SidebarAction, host: SidebarHostMenuPresenter) => {
    if (action.type === "select") onSelectView(action.id);
    else if (action.type === "sectionAction" && action.sectionId === LISTS_SECTION && action.id === NEW_LIST_ACTION) {
      if (canEdit) onCreateList();
    } else if (action.type === "contextMenu" && canEdit) {
      const list = lists.find((entry) => `list:${entry.id}` === action.id);
      if (list) host.presentMenu(action.token, listMenuItems(list));
    }
  };

  const { hostSidebar } = useSidebarHost({ ctx, model, onAction: onSidebarAction });
  return hostSidebar ? null : <PeopleNavColumn {...props} listMenuItems={listMenuItems} />;
}

function PeopleNavColumn(props: PeopleNavRailProps & { listMenuItems: (list: PeopleList) => ContextMenuItem[] }) {
  const ctx = useAppletCtx();
  const railId = useId();
  const railRef = useRef<HTMLElement>(null);
  const dragStartWidth = useRef<number>(DEFAULT_WIDTH);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [maxWidth, setMaxWidth] = useState(MAX_WIDTH);
  const [savedWidth, setSavedWidth] = useAppletUiState(ctx, "people:navWidth", DEFAULT_WIDTH);
  const preferredWidth = Number.isFinite(savedWidth) ? savedWidth : DEFAULT_WIDTH;

  useLayoutEffect(() => {
    const page = railRef.current?.parentElement;
    if (!page) return;
    const updateMaxWidth = () => {
      if (page.clientWidth === 0) return;
      setMaxWidth(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.floor(page.clientWidth / 2))));
    };
    updateMaxWidth();
    const observer = new ResizeObserver(updateMaxWidth);
    observer.observe(page);
    return () => observer.disconnect();
  }, []);

  const { size: width, setSize, handleProps } = useResize({
    size: preferredWidth,
    defaultSize: DEFAULT_WIDTH,
    min: MIN_WIDTH,
    max: maxWidth,
    edge: "right",
    onResizeEnd: (nextWidth) => {
      if (nextWidth !== dragStartWidth.current) {
        setSavedWidth(nextWidth);
      } else {
        // Hydration can finish during a drag, when useResize defers controlled updates.
        setSize(Math.min(maxWidth, Math.max(MIN_WIDTH, preferredWidth)));
      }
    },
  });

  const onResizeKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    let nextWidth: number;
    switch (event.key) {
      case "ArrowLeft": nextWidth = Math.max(MIN_WIDTH, width - KEYBOARD_STEP); break;
      case "ArrowRight": nextWidth = Math.min(maxWidth, width + KEYBOARD_STEP); break;
      case "Home": nextWidth = MIN_WIDTH; break;
      case "End": nextWidth = maxWidth; break;
      default: return;
    }
    event.preventDefault();
    if (nextWidth !== width) {
      setSize(nextWidth);
      setSavedWidth(nextWidth);
    }
  };

  const openListMenu = (event: React.MouseEvent, list: PeopleList) => {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({
      x: event.clientX,
      y: event.clientY,
      items: props.listMenuItems(list),
    });
  };

  return (
    <aside
      ref={railRef}
      id={railId}
      className="comp-people-nav relative flex h-full shrink-0 flex-col border-r-[0.5px] border-header-border px-2 py-2"
      style={{ width }}
    >
      <nav className="comp-people-nav__primary space-y-1">
        <NavItem
          icon={UsersRound}
          label="All people"
          active={props.view === "all"}
          count={props.peopleCount}
          onClick={() => props.onSelectView("all")}
        />
      </nav>

      <div className="comp-people-nav__lists-heading flex shrink-0 items-center justify-between px-1 pt-3 pb-1">
        <span className="nav-section-title">People List</span>
        <button
          type="button"
          title="New List"
          onClick={props.onCreateList}
          disabled={!props.canEdit}
          className="comp-people-nav__add-list flex h-6 w-6 items-center justify-center rounded hover:bg-foreground/[0.08]"
        >
          <Plus size={14} />
        </button>
      </div>
      <div className="comp-people-nav__lists min-h-0 flex-1 space-y-1 overflow-y-auto">
        {props.lists.length === 0 ? (
          <p className="comp-people-nav__empty px-1.5 py-1 opacity-70">No lists yet.</p>
        ) : props.lists.map((list) => (
          <button
            key={list.id}
            type="button"
            onClick={() => props.onSelectView(`list:${list.id}`)}
            onContextMenu={props.canEdit ? (event) => openListMenu(event, list) : undefined}
            className={`comp-people-nav__item flex w-full items-center gap-2 rounded-lg p-1.5 text-left ${
              props.view === `list:${list.id}`
                ? "comp-people-nav__item--active bg-foreground/5"
                : "hover:bg-foreground/5"
            }`}
          >
            <span className="comp-people-nav__icon flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-foreground/10 bg-foreground/[0.06]">
              <ListIcon list={list} size={14} />
            </span>
            <span className="comp-people-nav__label min-w-0 flex-1 truncate">{list.name}</span>
            <span className="comp-people-nav__count shrink-0 pr-1 opacity-70">{list.memberIds.length}</span>
          </button>
        ))}
      </div>

      <ResizeHandle
        edge="right"
        className="comp-people-nav__resize-handle focus-visible:bg-foreground/10"
        role="separator"
        aria-label="People categories width"
        aria-orientation="vertical"
        aria-controls={railId}
        aria-valuemin={MIN_WIDTH}
        aria-valuemax={maxWidth}
        aria-valuenow={width}
        tabIndex={0}
        onMouseDown={(event) => {
          if (event.button !== 0) return;
          dragStartWidth.current = width;
          handleProps.onMouseDown(event);
        }}
        onKeyDown={onResizeKeyDown}
      />
      <ContextMenu state={contextMenu} onClose={() => setContextMenu(null)} />
    </aside>
  );
}
