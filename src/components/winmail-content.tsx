import { Actions, AttachmentStore, React, Utils } from 'mailspring-exports';
import { AttachmentItem, ImageAttachmentItem } from 'mailspring-component-kit';
import { Extraction, extractionFor, isWinmail } from '../extraction';
import { Meeting } from '../meeting';
import { locale, t } from '../settings';
import { htmlToText } from '../tnef';

const { useEffect, useState } = React;

// The sync engine may still be downloading the attachment.
const RETRIES = [2000, 5000, 15000];

function Attachment({ file }: { file: any }) {
  const isImage = Utils.shouldDisplayAsImage(file);
  const Item = isImage ? ImageAttachmentItem : AttachmentItem;
  const preview = AppEnv.config.get('core.attachments.displayFilePreview')
    ? AttachmentStore.previewPathForFile(file.id)
    : null;
  return (
    <Item
      focusable
      filePath={AttachmentStore.pathForFile(file)}
      contentType={file.contentType}
      displayName={file.displayName()}
      displaySize={file.displayFileSize()}
      fileIconName={`file-${file.displayExtension()}.png`}
      filePreviewPath={preview}
      onOpenAttachment={() => Actions.fetchAndOpenFile(file)}
      onSaveAttachment={() => Actions.fetchAndSaveFile(file)}
      onRemoveAttachment={null}
    />
  );
}

function formatWhen({ start, end, allDay }: Meeting): string {
  if (!start) return '';
  const lang = locale();
  const hour12 = AppEnv.config.get('core.workspace.use24HourClock') ? false : undefined;
  const day = (d: Date) =>
    d.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const time = (d: Date) => d.toLocaleTimeString(lang, { hour: 'numeric', minute: '2-digit', hour12 });
  if (allDay) {
    // The end is the midnight after the last day.
    const last = end && end > start ? new Date(end.getTime() - 1) : start;
    return day(start) === day(last) ? day(start) : `${day(start)} - ${day(last)}`;
  }
  if (!end || end <= start) return `${day(start)}, ${time(start)}`;
  const sameDay = start.toDateString() === end.toDateString();
  return `${day(start)}, ${time(start)} - ${sameDay ? '' : `${day(end)}, `}${time(end)}`;
}

function MeetingCard({ content, name }: { content: Extraction; name: string }) {
  const { meeting, calendarFile } = content;
  if (!meeting) return null;
  const heading =
    meeting.kind === 'cancelled'
      ? t('cancelled')
      : meeting.kind === 'response'
        ? t('response')
        : t('meeting');
  const organizer = meeting.organizer && (meeting.organizer.name || meeting.organizer.email);
  return (
    <div className={`winmail-meeting is-${meeting.kind}`}>
      <div className="winmail-meeting-details">
        <div className="winmail-meeting-heading">{heading}</div>
        <div className="winmail-meeting-title">{meeting.title}</div>
        {meeting.start && <div>{formatWhen(meeting)}</div>}
        {meeting.location && <div>{meeting.location}</div>}
        {organizer && meeting.kind !== 'response' && <div>{organizer}</div>}
        {meeting.recurring && <div className="winmail-note">{t('recurring', name)}</div>}
      </div>
      {calendarFile && (
        <button
          className="btn"
          title={t('addHint')}
          onClick={() => Actions.fetchAndOpenFile(calendarFile)}
        >
          {t('addToCalendar')}
        </button>
      )}
    </div>
  );
}

function hasOwnText(message: any): boolean {
  const body = message.body || '';
  const text = message.plaintext ? body : htmlToText(body);
  // Images without words are content too.
  return text.trim().length > 0 || (!message.plaintext && /<img\b/i.test(body));
}

function WinmailFile({ file, message }: { file: any; message: any }) {
  const [content, setContent] = useState<Extraction | null>(null);
  const [failed, setFailed] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: any = null;
    const attempt = (n: number) => {
      extractionFor(file).then(
        (result) => {
          if (!active) return;
          setFailed(false);
          setContent(result);
          // Asks Mailspring for the previews, as it does for its own attachments.
          result.files.forEach((f) => Actions.fetchFile(f));
        },
        () => {
          if (!active) return;
          setFailed(true);
          if (n < RETRIES.length) timer = setTimeout(() => attempt(n + 1), RETRIES[n]);
        }
      );
    };
    setContent(null);
    setFailed(false);
    attempt(0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [file.id]);

  useEffect(() => AttachmentStore.listen(() => setTick((x) => x + 1)), []);

  const name = file.displayName();
  if (!content) {
    if (!failed) return null;
    return (
      <div className="winmail-content">
        <div className="winmail-summary">{t('failed', name)}</div>
        <div className="attachments-area">
          <Attachment file={file} />
        </div>
      </div>
    );
  }

  const { files, text, truncated, meeting } = content;
  const showText = !!text && !hasOwnText(message);
  let summary = t('nothing', name);
  if (files.length === 1) summary = t('oneFile', name);
  else if (files.length > 1) summary = t('files', name, files.length);
  else if (showText) summary = t('textOnly', name);
  else if (truncated) summary = t('truncated');

  const images = files.filter((f) => Utils.shouldDisplayAsImage(f));
  const others = files.filter((f) => !images.includes(f));

  return (
    <div className="winmail-content">
      <MeetingCard content={content} name={name} />
      {showText && <div className="winmail-text">{text}</div>}
      <div className="winmail-summary">
        {(!meeting || files.length > 0) && <span>{summary}</span>}
        {truncated && files.length > 0 && <span className="winmail-note">{t('truncated')}</span>}
        {files.length > 1 && (
          <a role="button" onClick={() => Actions.fetchAndSaveAllFiles(files)}>
            {t('saveAll')}
          </a>
        )}
        <a role="button" onClick={() => Actions.fetchAndSaveFile(file)}>
          {t('original')}
        </a>
      </div>
      {files.length > 0 && (
        <div className="attachments-area">
          {[...others, ...images].map((f) => (
            <Attachment key={f.id} file={f} />
          ))}
        </div>
      )}
    </div>
  );
}

/** What was inside the winmail.dat of a message, under its body (role "MessageFooterStatus"). */
export default function WinmailContent({ message }: { message: any }) {
  if (!message || message.draft) return null;
  const files = (message.files || []).filter(isWinmail);
  if (!files.length) return null;
  return (
    <div className="winmail-reader">
      {files.map((file: any) => (
        <WinmailFile key={file.id} file={file} message={message} />
      ))}
    </div>
  );
}

WinmailContent.displayName = 'WinmailContent';
