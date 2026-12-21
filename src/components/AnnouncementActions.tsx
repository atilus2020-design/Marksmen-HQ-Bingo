import { deleteAnnouncement, setAnnouncementPinned } from "@/app/actions/ministry";

/** Pin/unpin and delete controls for one announcement. Render only for leadership. */
export function AnnouncementActions({ id, title, pinned, back }: { id: string; title: string; pinned: boolean; back: string }) {
  return (
    <div className="mt-1 flex flex-wrap items-start gap-2">
      <form action={setAnnouncementPinned.bind(null, !pinned)}>
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="id" value={id} />
        <button className="btn-ghost px-3 text-sm" aria-label={`${pinned ? "Unpin" : "Pin"} announcement: ${title}`}>
          {pinned ? "Unpin" : "Pin"}
        </button>
      </form>
      <details className="group">
        <summary className="btn-ghost cursor-pointer list-none px-3 text-sm" aria-label={`Delete announcement: ${title}`}>
          Delete
        </summary>
        <form action={deleteAnnouncement} className="mt-2 flex flex-wrap items-center gap-2">
          <input type="hidden" name="back" value={back} />
          <input type="hidden" name="id" value={id} />
          <span className="text-sm">Delete for everyone?</span>
          <button className="btn-danger px-3 text-sm">Yes, delete</button>
        </form>
      </details>
    </div>
  );
}
