// Existing people share one tabbed panel. The Add flow uses the same details form.

import { useState } from "react";
import { X, Mail, Phone, Link2, LocateFixed } from "lucide-react";
import { SegmentedToggle, useToast } from "@rightplace/ui";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import type { Person, PeopleList, NoteEntry, Task } from "../../types.js";
import type { Vocab, VocabItem } from "../../lib/vocab.js";
import { openTasks } from "../../lib/tasks.js";
import PersonAvatar from "../PersonAvatar.js";
import PersonDetailsForm from "./PersonDetailsForm.js";
import PersonDetailsSummary from "./PersonDetailsSummary.js";
import ActivityTab from "./ActivityTab.js";
import TasksTab from "./TasksTab.js";
import PersonEmailReader from "./PersonEmailReader.js";

export interface PersonDetailPanelProps {
  ctx: AppletCtx;
  person: Person | null;
  readOnly: boolean;
  onClose: () => void;
  onSave: (person: Person, listIds: string[]) => Promise<void> | void;
  onNotesChange: (personId: string, notes: NoteEntry[]) => Promise<void>;
  onTasksChange: (personId: string, tasks: Task[]) => Promise<void>;
  onNextStepChange: (personId: string, nextStep: string | null) => Promise<void>;
  onNoteAppend: (personId: string, body: string) => Promise<void>;
  vocab: Vocab;
  onCreateVocab: (kind: "role" | "tag", item: VocabItem) => void;
  lists: PeopleList[];
  /** Scroll to + highlight this person's row in the table. */
  onLocate?: (personId: string) => void;
}

type TabId = "details" | "activity";

export default function PersonDetailPanel(props: PersonDetailPanelProps) {
  const { ctx, person, readOnly, onClose, onSave, onNotesChange, onTasksChange, onNextStepChange, onNoteAppend, vocab, onCreateVocab, lists, onLocate } = props;
  const toast = useToast();
  const isAdd = !person;
  const openCount = person ? openTasks(person).length : 0;
  const [selectedTab, setSelectedTab] = useState<TabId>("details");
  const [editingDetails, setEditingDetails] = useState(false);
  const tab = readOnly ? "details" : selectedTab;
  const switchTab = (next: TabId) => {
    if (next === tab) return;
    setSelectedTab(next);
    setEditingDetails(false);
  };

  const [reader, setReader] = useState<{ threadId: number | null; messageId: number; accountId: number } | null>(null);

  const copyEmail = () => {
    if (!person?.primaryEmail) return;
    void navigator.clipboard?.writeText(person.primaryEmail);
    toast({ title: "Address copied", severity: "info" });
  };

  const detailsProps = { person, onSave, vocab, onCreateVocab, lists };

  return (
    <div className="comp-person-detail relative h-full flex flex-col bg-card">
      <div
        className="comp-person-detail__header shrink-0 flex items-center justify-between gap-2 px-3 border-b-[0.5px] border-header-border"
        style={{ height: "var(--toolbar-height)" }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <PersonAvatar
            avatarUrl={person?.avatarUrl ?? null}
            email={person?.primaryEmail ?? null}
            name={person?.name ?? null}
            size={26}
            shape="square"
            className="comp-person-detail__avatar"
          />
          <h2 className="truncate font-semibold tracking-tight">
            {person?.name || person?.primaryEmail || (isAdd ? "Add Person" : "Person")}
          </h2>
          {!isAdd && person && onLocate && (
            <button
              type="button"
              title="Find in table"
              onClick={() => onLocate(person.id)}
              className="comp-person-detail__locate flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-foreground/10"
            >
              <LocateFixed size={13} className="opacity-70" />
            </button>
          )}
          {person?.company || person?.roles.length ? (
            <span className="truncate opacity-70">
              {[person?.roles.join(" · "), person?.company].filter(Boolean).join(" · ")}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label="Close details"
            title="Close details"
            onClick={onClose}
            className="comp-person-detail__close flex h-6 w-6 items-center justify-center rounded-md hover:bg-foreground/5"
          >
            <X size={14} className="opacity-70" />
          </button>
        </div>
      </div>

      {person && (person.primaryEmail || person.phone || person.sources.length > 0) && (
        <div className="comp-person-detail__quickbar shrink-0 flex items-center gap-3 px-3 py-1.5 border-b-[0.5px] border-header-border">
          {person.primaryEmail && (
            <button
              type="button"
              onClick={copyEmail}
              title="Copy email address"
              className="comp-person-detail__quick-email flex min-w-0 items-center gap-1.5 opacity-70 hover:opacity-100"
            >
              <Mail size={13} className="shrink-0" />
              <span className="min-w-0 truncate">{person.primaryEmail}</span>
            </button>
          )}
          {person.phone && (
            <span className="flex min-w-0 items-center gap-1.5 opacity-70">
              <Phone size={13} className="shrink-0" />
              <span className="min-w-0 truncate">{person.phone}</span>
            </span>
          )}
          {person.sources.length > 0 && (
            <span className="flex shrink-0 items-center gap-1.5 opacity-70">
              <Link2 size={13} />
              {person.sources.length}
            </span>
          )}
        </div>
      )}

      {isAdd ? (
        <PersonDetailsForm {...detailsProps} onClose={onClose} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {!readOnly && (
            <div className="comp-person-detail__tabs shrink-0 px-3 pt-2 pb-1">
              <SegmentedToggle<TabId>
                aria-label="Person details"
                value={tab}
                onChange={switchTab}
                options={[
                  { value: "details", label: "Details" },
                  { value: "activity", label: "Activity" },
                ]}
              />
            </div>
          )}
          <div className="comp-person-detail__content flex min-h-0 flex-1 flex-col">
            {tab === "activity" && (
              <ActivityTab
                ctx={ctx}
                person={person}
                onNotesChange={onNotesChange}
                onOpenEmail={(threadId, messageId, accountId) => setReader({ threadId, messageId, accountId })}
                tasks={{
                  openCount,
                  content: (
                    <TasksTab
                      ctx={ctx}
                      person={person}
                      onTasksChange={onTasksChange}
                      onNextStepChange={onNextStepChange}
                      onNoteAppend={onNoteAppend}
                    />
                  ),
                }}
              />
            )}
            {tab === "details" && (
              editingDetails && !readOnly ? (
                <PersonDetailsForm {...detailsProps} onClose={() => setEditingDetails(false)} />
              ) : (
                <PersonDetailsSummary person={person} onEdit={readOnly ? undefined : () => setEditingDetails(true)} />
              )
            )}
          </div>
        </div>
      )}

      {reader && (
        <div
          className="comp-person-detail__reader absolute inset-x-0 bottom-0 z-10 bg-card"
          style={{ top: "var(--toolbar-height)" }}
        >
          <PersonEmailReader
            ctx={ctx}
            threadId={reader.threadId}
            messageId={reader.messageId}
            accountId={reader.accountId}
            onBack={() => setReader(null)}
          />
        </div>
      )}
    </div>
  );
}
