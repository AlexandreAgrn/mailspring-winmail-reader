import { ComponentRegistry, ExtensionRegistry, MessageViewExtension } from 'mailspring-exports';
import WinmailContent from './components/winmail-content';
import { cleanUp, clearExtractions, isWinmail } from './extraction';

/** Hides winmail.dat from the attachments: WinmailContent shows what is inside instead. */
class WinmailAttachmentFilter extends MessageViewExtension {
  static filterMessageFiles({ message, files }: { message: any; files: any[] }): any[] {
    if (message.draft) return files;
    return files.filter((f) => !isWinmail(f));
  }
}

let cleanUpTimer: any = null;

export function activate() {
  ExtensionRegistry.MessageView.register(WinmailAttachmentFilter);
  ComponentRegistry.register(WinmailContent, { role: 'MessageFooterStatus' });
  // Once per launch, away from the busy start of the app.
  if (AppEnv.isMainWindow()) cleanUpTimer = setTimeout(() => cleanUp(), 60000);
}

export function deactivate() {
  ExtensionRegistry.MessageView.unregister(WinmailAttachmentFilter);
  ComponentRegistry.unregister(WinmailContent);
  clearTimeout(cleanUpTimer);
  clearExtractions();
}
