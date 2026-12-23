# Troubleshooting

## No sound

- Press **Start the studio**. Browsers only allow audio after a click or tap.
- On iPhone and iPad, turn off silent mode (the switch on the side), or use headphones.
- Check that the track is on and not muted by a solo on another track.

## Crackles or dropouts

- Close other heavy tabs and apps.
- Lower the number of unison voices on synths and pads, or turn off effects you do not need.
- On phones, plug in the charger: some phones slow the CPU on battery saver.

## No sound from the microphone

- Allow the microphone when the browser asks. If you blocked it, use the icon at the left of the address bar.
- Pick the right input on the audio track and press **Check the level**.
- The site must be on https or localhost.

## Takes are early or late

Open the gear, go to **Recording** and choose **Measure the delay**. Avoid Bluetooth for recording.

## MIDI device not found

- Use Chrome, Edge, Firefox or Android Chrome. Safari does not support Web MIDI.
- The site must be on https or localhost. A LAN address over http does not get MIDI.
- Plug the device in before opening the page, or reload after plugging it in.
- Firefox asks for permission through a site add-on prompt the first time.

## No sound in the DJ headphones

- Press **Set up headphones** under the crossfader in the DJ view and choose where the headphones are. Use **Test** to find the right channels.
- Press the headphone button on the deck, and turn up the headphone level.
- If the mixer shows only 2 channels, see [The mixer shows only 2 channels](dj.md#the-mixer-shows-only-2-channels).

## Library instruments do not load

Versilian library instruments stream from a public CDN the first time you load them. Check your connection, then try again. Once loaded they are cached and work offline.

## The USB export downloads a zip instead of writing to the drive

Writing straight to a drive needs the File System Access API, which Chrome and Edge have. In other browsers, unzip the download onto the stick. The layout is the same.

## Rekordbox or Traktor shows missing files

Set **Music folder** in the DJ library to where the audio files are on your computer before exporting XML or NML. USB exports set the paths themselves.

## `openprod render` says it needs playwright-core

```sh
npm install --no-save playwright-core
```

It also needs Google Chrome or Chromium. If Chrome is installed somewhere unusual:

```sh
OPENPROD_CHROME="/path/to/chrome" npx openprod render night-drive
```

## Start over

Your project, library and settings live in the browser. To reset everything, clear the site's data in your browser settings (this deletes the DJ library too). Use Songs > Export project for each song before clearing site data. Ctrl+S only saves locally.

## Still stuck

Run `npx openprod doctor` and open an issue at https://github.com/torinvdb/OpenProd/issues with what it prints, your browser and your device.
