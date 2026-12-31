"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = WinmailContent;
const mailspring_exports_1 = require("mailspring-exports");
const mailspring_component_kit_1 = require("mailspring-component-kit");
const extraction_1 = require("../extraction");
const settings_1 = require("../settings");
const tnef_1 = require("../tnef");
const { useEffect, useState } = mailspring_exports_1.React;
// The sync engine may still be downloading the attachment.
const RETRIES = [2000, 5000, 15000];
function Attachment({ file }) {
    const isImage = mailspring_exports_1.Utils.shouldDisplayAsImage(file);
    const Item = isImage ? mailspring_component_kit_1.ImageAttachmentItem : mailspring_component_kit_1.AttachmentItem;
    const preview = AppEnv.config.get('core.attachments.displayFilePreview')
        ? mailspring_exports_1.AttachmentStore.previewPathForFile(file.id)
        : null;
    return (mailspring_exports_1.React.createElement(Item, { focusable: true, filePath: mailspring_exports_1.AttachmentStore.pathForFile(file), contentType: file.contentType, displayName: file.displayName(), displaySize: file.displayFileSize(), fileIconName: `file-${file.displayExtension()}.png`, filePreviewPath: preview, onOpenAttachment: () => mailspring_exports_1.Actions.fetchAndOpenFile(file), onSaveAttachment: () => mailspring_exports_1.Actions.fetchAndSaveFile(file), onRemoveAttachment: null }));
}
function formatWhen({ start, end, allDay }) {
    if (!start)
        return '';
    const lang = (0, settings_1.locale)();
    const hour12 = AppEnv.config.get('core.workspace.use24HourClock') ? false : undefined;
    const day = (d) => d.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const time = (d) => d.toLocaleTimeString(lang, { hour: 'numeric', minute: '2-digit', hour12 });
    if (allDay) {
        // The end is the midnight after the last day.
        const last = end && end > start ? new Date(end.getTime() - 1) : start;
        return day(start) === day(last) ? day(start) : `${day(start)} - ${day(last)}`;
    }
    if (!end || end <= start)
        return `${day(start)}, ${time(start)}`;
    const sameDay = start.toDateString() === end.toDateString();
    return `${day(start)}, ${time(start)} - ${sameDay ? '' : `${day(end)}, `}${time(end)}`;
}
function MeetingCard({ content, name }) {
    const { meeting, calendarFile } = content;
    if (!meeting)
        return null;
    const heading = meeting.kind === 'cancelled'
        ? (0, settings_1.t)('cancelled')
        : meeting.kind === 'response'
            ? (0, settings_1.t)('response')
            : (0, settings_1.t)('meeting');
    const organizer = meeting.organizer && (meeting.organizer.name || meeting.organizer.email);
    return (mailspring_exports_1.React.createElement("div", { className: `winmail-meeting is-${meeting.kind}` },
        mailspring_exports_1.React.createElement("div", { className: "winmail-meeting-details" },
            mailspring_exports_1.React.createElement("div", { className: "winmail-meeting-heading" }, heading),
            mailspring_exports_1.React.createElement("div", { className: "winmail-meeting-title" }, meeting.title),
            meeting.start && mailspring_exports_1.React.createElement("div", null, formatWhen(meeting)),
            meeting.location && mailspring_exports_1.React.createElement("div", null, meeting.location),
            organizer && meeting.kind !== 'response' && mailspring_exports_1.React.createElement("div", null, organizer),
            meeting.recurring && mailspring_exports_1.React.createElement("div", { className: "winmail-note" }, (0, settings_1.t)('recurring', name))),
        calendarFile && (mailspring_exports_1.React.createElement("button", { className: "btn", title: (0, settings_1.t)('addHint'), onClick: () => mailspring_exports_1.Actions.fetchAndOpenFile(calendarFile) }, (0, settings_1.t)('addToCalendar')))));
}
function hasOwnText(message) {
    const body = message.body || '';
    const text = message.plaintext ? body : (0, tnef_1.htmlToText)(body);
    // Images without words are content too.
    return text.trim().length > 0 || (!message.plaintext && /<img\b/i.test(body));
}
function WinmailFile({ file, message }) {
    const [content, setContent] = useState(null);
    const [failed, setFailed] = useState(false);
    const [, setTick] = useState(0);
    useEffect(() => {
        let active = true;
        let timer = null;
        const attempt = (n) => {
            (0, extraction_1.extractionFor)(file).then((result) => {
                if (!active)
                    return;
                setFailed(false);
                setContent(result);
                // Asks Mailspring for the previews, as it does for its own attachments.
                result.files.forEach((f) => mailspring_exports_1.Actions.fetchFile(f));
            }, () => {
                if (!active)
                    return;
                setFailed(true);
                if (n < RETRIES.length)
                    timer = setTimeout(() => attempt(n + 1), RETRIES[n]);
            });
        };
        setContent(null);
        setFailed(false);
        attempt(0);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [file.id]);
    useEffect(() => mailspring_exports_1.AttachmentStore.listen(() => setTick((x) => x + 1)), []);
    const name = file.displayName();
    if (!content) {
        if (!failed)
            return null;
        return (mailspring_exports_1.React.createElement("div", { className: "winmail-content" },
            mailspring_exports_1.React.createElement("div", { className: "winmail-summary" }, (0, settings_1.t)('failed', name)),
            mailspring_exports_1.React.createElement("div", { className: "attachments-area" },
                mailspring_exports_1.React.createElement(Attachment, { file: file }))));
    }
    const { files, text, truncated, meeting } = content;
    const showText = !!text && !hasOwnText(message);
    let summary = (0, settings_1.t)('nothing', name);
    if (files.length === 1)
        summary = (0, settings_1.t)('oneFile', name);
    else if (files.length > 1)
        summary = (0, settings_1.t)('files', name, files.length);
    else if (showText)
        summary = (0, settings_1.t)('textOnly', name);
    else if (truncated)
        summary = (0, settings_1.t)('truncated');
    const images = files.filter((f) => mailspring_exports_1.Utils.shouldDisplayAsImage(f));
    const others = files.filter((f) => !images.includes(f));
    return (mailspring_exports_1.React.createElement("div", { className: "winmail-content" },
        mailspring_exports_1.React.createElement(MeetingCard, { content: content, name: name }),
        showText && mailspring_exports_1.React.createElement("div", { className: "winmail-text" }, text),
        mailspring_exports_1.React.createElement("div", { className: "winmail-summary" },
            (!meeting || files.length > 0) && mailspring_exports_1.React.createElement("span", null, summary),
            truncated && files.length > 0 && mailspring_exports_1.React.createElement("span", { className: "winmail-note" }, (0, settings_1.t)('truncated')),
            files.length > 1 && (mailspring_exports_1.React.createElement("a", { role: "button", onClick: () => mailspring_exports_1.Actions.fetchAndSaveAllFiles(files) }, (0, settings_1.t)('saveAll'))),
            mailspring_exports_1.React.createElement("a", { role: "button", onClick: () => mailspring_exports_1.Actions.fetchAndSaveFile(file) }, (0, settings_1.t)('original'))),
        files.length > 0 && (mailspring_exports_1.React.createElement("div", { className: "attachments-area" }, [...others, ...images].map((f) => (mailspring_exports_1.React.createElement(Attachment, { key: f.id, file: f })))))));
}
/** What was inside the winmail.dat of a message, under its body (role "MessageFooterStatus"). */
function WinmailContent({ message }) {
    if (!message || message.draft)
        return null;
    const files = (message.files || []).filter(extraction_1.isWinmail);
    if (!files.length)
        return null;
    return (mailspring_exports_1.React.createElement("div", { className: "winmail-reader" }, files.map((file) => (mailspring_exports_1.React.createElement(WinmailFile, { key: file.id, file: file, message: message })))));
}
WinmailContent.displayName = 'WinmailContent';
