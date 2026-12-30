<p><picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="branding/hero.png">
  <img src="branding/hero.webp" alt="LibreFileNow. Paste a link, keep the file." width="100%">
</picture></p>

### Paste a link and keep the file. Video, audio, images, courses and torrents, on your own computer.

<img src="branding/home.webp" alt="Home: a large link field under a video symbol printed in dots, which fills with coral ink as the download advances" width="100%">

The drawing is the download. Its dots take the shape of the site you pasted, then fill with ink as the file arrives.

<br>

## Drop anything

Drop links, text, lists or `.torrent` files anywhere in the window. Repeated links are removed. Pick best video, 1080p or audio only, and it starts.

<img src="branding/downloads.webp" alt="Downloads: three files with a large percentage, speed and time left, and a queue below" width="100%">

The history is searchable, with filters and a summary of what you saved.

<br>

## 156 tools

Convert, transcribe, compress, clean up. Pin the ones you use, and find the rest by typing.

<img src="branding/tools.webp" alt="Tools: an index of 156 tools grouped by YouTube, X, documents, images and more" width="100%">

It has 14 themes and 12 languages.

<br>

## Run locally with Docker

On Linux x86-64 or Windows with Linux containers, run this from a checkout with Docker Compose v2.

```sh
docker compose up -d --build --wait
```

Open [LibreFileNow](http://127.0.0.1:17680/) in your browser. This runs the Svelte interface with the real download queue and a persistent profile. The first build compiles the Rust application and can take several minutes.

By default Docker stores files in the `downloads` volume. See [Docker setup](docker/README.md) to use your own folder, change the port, or check which desktop features are available. Keep the service on this computer. It has no login or multi-user isolation.

<br>

## Try the interface with sample data

This opens the whole interface in your browser with sample data. Nothing is downloaded. You need Node 22 and pnpm 10.

```sh
git clone https://github.com/loganknox/librefilenow && cd librefilenow
pnpm install
pnpm dev:demo
```

Open `http://localhost:1430`.

<br>

## Build the desktop app

You also need [Rust](https://rustup.rs) and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```sh
pnpm tauri dev
pnpm tauri build
```

It is made with Tauri 2, Rust and Svelte 5, and uses yt-dlp and FFmpeg. The design notes are in [DESIGN.md](DESIGN.md).

<br>

## Good to know

- This edition changes the interface only. It was tested in the browser with sample data. The desktop build has not been tested yet, and there are no installers here.
- Inside the app you will still read LibreGet, its original name. Updates and announcements also come from the original project, so accepting an update brings back the original interface.
- It opens only what your own account can already open, and it does not remove DRM. Download what you have the right to keep.

<br>

## Licence and credits

[GPL-3.0](LICENSE). The bundled fonts use the [SIL Open Font License](static/fonts).

LibreFileNow, 25 December 2026: a redesigned interface with new functions, plus new covers, graphics and README. Based on [OpenSelena/libreget](https://github.com/OpenSelena/libreget) by OpenSelena, who wrote the software. LibreGet is itself based on [OmniGet](https://github.com/tonhowtf/omniget) by tonhowtf.

<br>

<a href="https://github.com/loganknox/librefilenow"><picture><source media="(prefers-reduced-motion: reduce)" srcset="branding/sign-still.svg"><img src="branding/sign.svg" alt="Libre File Now" width="100%"></picture></a>
