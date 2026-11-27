import { useEffect, useRef, useState } from "react";
import { Button, LoadingSpinner, SegmentedToggle } from "@rightplace/ui";
import { useAppletCtx } from "@rightplace/applet-host-compat/compat/appletCtx";
import { usePeopleDirectory, peopleSyncStatus } from "../hooks/usePeopleDirectory.js";
import { loadSettingsCategory, saveSettingsCategory, type SettingsCategory } from "../lib/peopleStore.js";
import SourcesSettings from "./SourcesSettings.js";
import RolesTagsSettings from "./RolesTagsSettings.js";

const CATEGORIES: { value: SettingsCategory; label: string }[] = [
  { value: "sync", label: "Sync" },
  { value: "roles-tags", label: "Roles & Tags" },
];

export default function PeopleSettingsPage({ section }: { section?: SettingsCategory }) {
  const ctx = useAppletCtx();
  const { snapshot, loading, error, conflict, reload, commitState, syncing, outcome, saveSources } = usePeopleDirectory(ctx);
  const [legacyCategory, setLegacyCategory] = useState<SettingsCategory>("sync");
  const categoryEdited = useRef(false);

  useEffect(() => {
    if (section) return;
    let active = true;
    void loadSettingsCategory(ctx).then((saved) => {
      if (active && !categoryEdited.current) setLegacyCategory(saved);
    }).catch(() => {});
    return () => { active = false; };
  }, [ctx, section]);

  const selectCategory = (next: SettingsCategory) => {
    categoryEdited.current = true;
    setLegacyCategory(next);
    void saveSettingsCategory(ctx, next).catch(() => {});
  };

  const category = section ?? legacyCategory;
  const readOnly = !snapshot || snapshot.readOnly || conflict;

  return (
    <div className="comp-people-settings h-full min-h-0 flex flex-col bg-background">
      {!section && (
        <div
          className="comp-people-settings__toolbar shrink-0 flex items-center border-b-[0.5px] border-header-border px-3"
          style={{ height: "var(--toolbar-height)" }}
        >
          <SegmentedToggle
            aria-label="People settings"
            className="comp-people-settings__categories"
            options={CATEGORIES}
            value={category}
            onChange={selectCategory}
          />
        </div>
      )}
      {(conflict || error) && (
        <div className="comp-people-settings__error shrink-0 flex items-center gap-2 p-3" role="alert">
          <span className="flex-1">{error ?? "People changed in another view. Reload before saving."}</span>
          <Button size="sm" variant="outline" onClick={() => void reload()}>Reload</Button>
        </div>
      )}
      {snapshot?.readOnly && (
        <div className="comp-people-settings__read-only shrink-0 px-3 py-2 opacity-70" role="status">
          Update RightPlace to edit People settings.
        </div>
      )}
      <div className="comp-people-settings__content min-h-0 flex-1">
        {loading ? (
          <LoadingSpinner label="Loading People settings…" />
        ) : snapshot && (category === "sync" ? (
          <SourcesSettings
            ctx={ctx}
            selected={snapshot.syncConfig.selected}
            syncing={syncing}
            statusLabel={peopleSyncStatus(snapshot, syncing, outcome?.error)}
            errorTitle={outcome?.error}
            onSave={saveSources}
            readOnly={readOnly}
          />
        ) : (
          <RolesTagsSettings
            vocab={snapshot.vocab}
            onChange={(next) => void commitState({ vocab: next })}
            readOnly={readOnly}
          />
        ))}
      </div>
    </div>
  );
}
