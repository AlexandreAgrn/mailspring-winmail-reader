<h1 align="center">Winmail Reader for Mailspring</h1>

<p align="center">
  Opens the <code>winmail.dat</code> attachments that Outlook sends, right inside <a href="https://getmailspring.com">Mailspring</a>.
</p>

<p align="center">
  <a href="https://github.com/AlexandreAgrn/mailspring-winmail-reader/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/AlexandreAgrn/mailspring-winmail-reader?color=5558c8&label=release"></a>
  <img alt="Made for Mailspring 2" src="https://img.shields.io/badge/Mailspring-2.0-f0937a">
  <a href="LICENSE.md"><img alt="GPL-3.0 license" src="https://img.shields.io/badge/license-GPL--3.0-2e7a55"></a>
</p>

<p align="center"><img src="docs/files.png" alt="A message whose winmail.dat is replaced by the two files it contains" width="576"></p>

<sub>Illustration with fictional senders.</sub>

## ✨ What it does

Outlook and Exchange sometimes pack a message in a format of their own, TNEF. Other mail apps then show a single `winmail.dat` that nothing opens. This plugin shows what is inside instead:

- **The real files**, with their real names. They open, save, preview and drag like any other attachment.
- **Meeting invitations**, with their date and place, and a button that opens the event in your calendar app.
- **The text**, when the message itself arrived empty.
- **Attached messages**: their files and their text.
- **Or nothing at all:** most of the time `winmail.dat` only holds formatting. The plugin says so, and you can stop wondering what you missed.

The original `winmail.dat` can always be saved. If it cannot be read, it is shown as before.

<p align="center"><img src="docs/meeting.png" alt="A meeting invitation found in winmail.dat, with its date, place and an Add to calendar button" width="576"></p>

## 📦 Install

1. Download `winmail-reader-vX.Y.Z.zip` from the [latest release](https://github.com/AlexandreAgrn/mailspring-winmail-reader/releases/latest) and unzip it, or clone this repository **without** running `npm install`.
2. In Mailspring: **Developer > Install a Plugin...**, then choose the `winmail-reader` folder.
3. **Quit Mailspring completely (Cmd+Q) and relaunch it.**

To update, repeat these steps: a new version replaces the previous one.

To remove the plugin, quit Mailspring, then delete the `winmail-reader` folder from Mailspring's `packages` folder:

| System | Folder |
| --- | --- |
| macOS | `~/Library/Application Support/Mailspring/packages` |
| Windows | `%APPDATA%\Mailspring\packages` |
| Linux | `~/.config/Mailspring/packages` |

The files it unpacked stay in Mailspring's `files/tn/ef` folder, which can be deleted.

Requires Mailspring 2. Built and tested on Mailspring 2.0.3.

There is nothing to set. The plugin speaks English, French and German, following Mailspring's language.

## 🔒 Privacy and safety

- Everything happens on your computer, and the plugin makes no network requests.
- The decoder is written for this plugin, in TypeScript, with no dependency and no external program. Every length found in a file is checked before it is used, and folders in file names are ignored.
- Unpacked files are kept in Mailspring's own attachments folder, readable by you only. They are deleted after 14 days without use, and unpacked again if you open the message.
- A file that comes out of `winmail.dat` deserves the same caution as any attachment.

## Known limitations

- Repeated meetings: only the first date is read, and the plugin says so.
- Replies to an invitation (accept, decline) are not sent from the plugin.
- Forwarding the message forwards the original `winmail.dat`.
- Contacts and tasks sent by Outlook are shown as text only.

## 🎨 Companion theme: Brume

<p align="center">
  <a href="https://github.com/AlexandreAgrn/mailspring-theme-brume"><img src="https://raw.githubusercontent.com/AlexandreAgrn/mailspring-theme-brume/main/screenshots/brume.png" alt="Brume for Mailspring: navigation rail, thread list and a conversation" width="80%"></a>
</p>

[Brume](https://github.com/AlexandreAgrn/mailspring-theme-brume) is a light, pastel theme for Mailspring, in two variants, ready for Mailspring 2. Winmail Reader is fully compatible: the meeting card takes Brume's accent color, as in the picture above.

## 🛠️ Development

```sh
npm install
npm test        # compiles to lib/ and runs the tests
```

Mailspring does not compile TypeScript at runtime, so the compiled `lib/` folder is committed. Run `npm run build` before committing a change.

The tests build their own TNEF files (`test/tnef-builder.js`). The decoder was also compared with [`tnef`](https://github.com/verdammelt/tnef) on the sample files of that project: the extracted files are identical.

Formats: [MS-OXTNEF](https://learn.microsoft.com/openspecs/exchange_server_protocols/ms-oxtnef/), [MS-OXRTFCP](https://learn.microsoft.com/openspecs/exchange_server_protocols/ms-oxrtfcp/), [MS-OXOCAL](https://learn.microsoft.com/openspecs/exchange_server_protocols/ms-oxocal/).

## 💬 Feedback

A `winmail.dat` that is not read correctly? [Open an issue](https://github.com/AlexandreAgrn/mailspring-winmail-reader/issues) and describe what is missing. Do not attach the file if it holds anything private: a similar one, sent for the purpose, is just as useful.

## License

GPL-3.0, like Mailspring.
