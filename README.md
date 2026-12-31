# Doodh Khata

An offline voice ledger for milk vendors, in Marathi and Hindi. Everything is stored in SQLite on the phone; there is no server.

Built with Expo SDK 58 (React Native 0.88), TypeScript and Expo Router. If you know React for the web: components are `View`/`Text`/`Pressable` instead of HTML tags, styles are objects, and the files in `src/app` are the routes.

> Status: tested with unit tests and in a desktop browser with a simulated recogniser. **It has never run on a phone.** Work through the checklist below before giving it to a vendor.

## Requirements

- Node.js 22.16 or newer (the tests use its built-in SQLite)
- An Android phone (Android 7 or newer) and a USB cable
- For building on your own computer: JDK 17 and Android Studio with Android SDK Platform 37. Set `JAVA_HOME` and `ANDROID_HOME`, and add `$ANDROID_HOME/platform-tools` to `PATH`. Step by step: <https://docs.expo.dev/get-started/set-up-your-environment/> (choose Android, physical device, development build, local).
- For building in the cloud instead: only a free Expo account (<https://expo.dev/signup>)

```sh
npm install
```

**Expo Go will not work.** That app contains only a fixed set of native modules, and speech recognition (`expo-speech-recognition`) is not one of them. You need your own build, in one of these two ways.

## Run on your phone by USB

1. On the phone, open Settings > About phone and tap *Build number* seven times. Then turn on *USB debugging* in Developer options.
2. Connect the phone, accept the question on its screen, and check that it is listed as `device`:
   ```sh
   adb devices
   ```
3. Build, install and start:
   ```sh
   npx expo run:android --device
   ```

The first build downloads a lot and takes a while. It creates the `android/` folder. That folder is generated and git-ignored: change `app.json`, not the files in it.

After that, code changes appear on the phone while the dev server runs (`npx expo start` starts it again). Build again only after changing `app.json` or native packages.

This debug build needs the dev server on your computer. To try the app by itself, for example outdoors:

```sh
npx expo run:android --device --variant release
```

That is for testing only. It is not signed for the Play Store.

## Build in the cloud (EAS)

```sh
npx eas-cli@latest login
npx eas-cli@latest build:configure
```

The second command creates `eas.json`. Add a profile in it that makes an installable APK:

```json
{ "build": { "preview": { "distribution": "internal", "android": { "buildType": "apk" } } } }
```

Keep the other profiles in the file. Then:

```sh
npx eas-cli@latest build --platform android --profile preview
```

Open the link it prints on the phone and install the APK. Set your own package name first (next section). The Play Store needs the `production` profile and a Google Play developer account.

## App name and package name

Both are in `app.json`:

- `expo.name`: the name under the icon
- `expo.android.package`: the unique id, now the placeholder `com.example.doodhkhata`. Choose your own, such as `in.yourname.doodhkhata`, **before the first release**. Android treats another id as a different app, so an installed app and its data would not carry over.

Then recreate the native folder (this SDK does that from scratch by default) and build again:

```sh
npx expo prebuild --platform android
npx expo run:android --device
```

The name shown inside the app is `brand` in `src/i18n/mr.ts` and `src/i18n/hi.ts`. The microphone permission text is in `app.json`, in Marathi only.

## Tests

```sh
npm test            # unit tests; the storage tests run on real SQLite
npm run typecheck
npm run web         # quick look in a browser
```

The browser version is for development only. It keeps its data in `localStorage` and uses the browser's own speech recognition, if there is one.

## Folder map

| Folder | What is in it |
| --- | --- |
| `src/app` | Screens. `(tabs)` has Today, Customers, Bills, the customer page and Settings |
| `src/ui` | Shared components, sheets, voice flow and app state (`ledger.tsx`). `changes.ts` holds every ledger change with its undo |
| `src/domain` | Dates, plans, balances and bills. Plain functions without React. Start with its `README.md` and `types.ts` |
| `src/data` | SQLite storage, migrations, validation, backup and restore |
| `src/voice` | Sentence parser, choice between recogniser results, microphone, reading aloud |
| `src/i18n` | All texts. A missing Marathi or Hindi text is a compile error |
| `tests` | Unit tests |
| `docs` | The approved prototype |

`name.native.ts` is used on the phone and `name.ts` beside it in the browser. Money is whole paise, milk is whole millilitres, dates are `YYYY-MM-DD` strings.

Once the app has shipped, never edit an existing entry in `src/data/schema.ts`. Add a new migration at the end.

## Checklist for a real phone

Use a cheap phone too, and one with Android 12 or older if you can.

**Speech**
- [ ] The microphone question appears; after refusing, the message and the settings button work
- [ ] Marathi and Hindi commands are recognised outdoors, with traffic noise
- [ ] Customer names arrive in Devanagari, in commands and in the customer form
- [ ] Spoken quantity, rate, phone number and old dues fill the right field
- [ ] Without internet: offline recognition if the language is installed, otherwise a clear message
- [ ] The button to download the language does something useful
- [ ] The confirmation is read aloud, and the microphone does not hear it
- [ ] A phone call or switching apps while listening does no harm

**Data**
- [ ] Entries survive closing the app, restarting the phone and installing a newer build
- [ ] A backup sent by WhatsApp and by Drive can be restored on another phone
- [ ] After midnight, Today shows the new day

**Screen**
- [ ] Back closes an open sheet first, then goes back
- [ ] The keyboard does not cover the field being typed in, or Save
- [ ] The header and bottom bar are clear of the status bar, notch and gesture bar
- [ ] The whole microphone button reacts to touch, also its raised half
- [ ] Everything is readable with the largest system font
- [ ] Dark mode follows the phone
- [ ] TalkBack reads the buttons sensibly
- [ ] Scrolling is smooth with 100 or more customers

**Sharing**
- [ ] A bill opens the right WhatsApp chat, and a chooser when there is no phone number

## Known limits

- One phone, no sync. If the phone is lost, only the last backup remains. Backup files are not encrypted and contain names and phone numbers.
- The app cannot see whether a backup was really sent, so it asks.
- Speech recognition belongs to the phone. It may need internet and may send the audio to its provider, usually Google.
- One spoken sentence is one customer, one change and one day. Sentences with both milk and money are refused.
- A phone without a Marathi voice reads Marathi with its Hindi voice. With neither, it stays silent.
- Quantity and rate of a stopped customer cannot be corrected until the customer is restarted.
- One delivery per customer per day, at most 50 litres. Morning and evening are not separate.
- iOS has not been considered beyond what Expo provides.
