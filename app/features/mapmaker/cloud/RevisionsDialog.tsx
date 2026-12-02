"use client";
/**
 * The map's history: the current revision and the earlier ones the server
 * keeps (see MapDocuments on the API). Restoring one opens it in the editor
 * as an edit on top of the current revision, which the usual cloud save then
 * stores as a new revision. Nothing is overwritten: the version that was
 * current stays in this list and can be restored back.
 *
 * Restoring waits for the map to be saved, so edits not yet in the cloud are
 * never dropped by it.
 */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { maps } from "../../account/api";
import type { MapRevision } from "../../account/types";
import { errorMessage } from "../../account/ui";
import { Glyph } from "../glyphs";

function formatTime(iso: string, locale: string) {
  try {
    return new Date(iso).toLocaleString(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

export function RevisionsDialog({
  mapId,
  name,
  saved,
  onSaveNow,
  onRestore,
  onClose,
}: {
  mapId: string;
  name: string;
  /** Every edit is in the cloud: restoring loses nothing. */
  saved: boolean;
  onSaveNow: () => void;
  /** Opens a revision in the editor (resolves once it is open). */
  onRestore: (revision: number) => Promise<void>;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation(),
    dialog = useRef<HTMLDialogElement>(null);
  const [list, setList] = useState<MapRevision[] | null>(null),
    [loadError, setLoadError] = useState<unknown>(null),
    [restoring, setRestoring] = useState<number | null>(null),
    [restoreError, setRestoreError] = useState<unknown>(null);

  useEffect(() => {
    dialog.current?.showModal();
    let live = true;
    maps.revisions(mapId).then(
      (r) => {
        if (live) setList(r);
      },
      (e) => {
        if (live) setLoadError(e);
      },
    );
    return () => {
      live = false;
    };
  }, [mapId]);

  const busy = restoring !== null;
  const close = () => {
    if (!busy) onClose();
  };
  const restore = async (revision: number) => {
    setRestoring(revision);
    setRestoreError(null);
    try {
      await onRestore(revision);
    } catch (e) {
      setRestoreError(e);
      setRestoring(null);
    }
  };

  return (
    <dialog
      ref={dialog}
      className="mm-export-dialog mm-revisions"
      aria-labelledby="mm-revisions-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header className="mm-export-head">
        <div>
          <h2 id="mm-revisions-title">{t("mmRevTitle")}</h2>
          <p>{name || t("mmUntitledMap")}</p>
        </div>
        <button
          className="mm-export-close"
          onClick={close}
          aria-label={t("acUpgradeClose")}
          disabled={busy}
        >
          <Glyph name="close" size={14} />
        </button>
      </header>

      <p className="mm-export-note mm-revisions-intro">{t("mmRevIntro")}</p>

      {!saved && (
        <div className="mm-revisions-unsaved" role="status">
          <span>{t("mmRevUnsaved")}</span>
          <button className="secondary-button" onClick={onSaveNow}>
            {t("mmSaveNow")}
          </button>
        </div>
      )}

      {loadError ? (
        <p className="mm-export-error" role="alert">
          {errorMessage(t, loadError)}
        </p>
      ) : !list ? (
        <p className="mm-export-note">{t("acLoading")}</p>
      ) : (
        <ol className="mm-revisions-list">
          {list.map((r) => (
            <li key={r.revision} className={r.current ? "current" : ""}>
              <div className="mm-revisions-info">
                <b>
                  {r.saved_at
                    ? formatTime(r.saved_at, i18n.language)
                    : t("mmRevEarlier")}
                </b>
                <small>
                  {t("mmRevNumber", { n: r.revision })} ·{" "}
                  {t("mmRevSize", {
                    kb: Math.max(1, Math.round(r.bytes / 1024)).toLocaleString(
                      i18n.language,
                    ),
                  })}
                </small>
              </div>
              {r.current ? (
                <span className="mm-revisions-badge">{t("mmRevCurrent")}</span>
              ) : (
                <button
                  className="secondary-button"
                  disabled={!saved || busy}
                  onClick={() => void restore(r.revision)}
                >
                  {restoring === r.revision
                    ? t("mmRevRestoring")
                    : t("mmRevRestore")}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}

      {!!restoreError && (
        <p className="mm-export-error" role="alert">
          {errorMessage(t, restoreError)}
        </p>
      )}
    </dialog>
  );
}
