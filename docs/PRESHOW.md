# Preshow: slides, theater intro and trailers

Five buttons at the top of the Streaming tab, next to the playback keys: **Slides**, **Intro**, **G/PG**, **PG-13**, **R/NR**. A tap plays a clip full screen on the Android TV box: a black screen, then straight into the clip, with no app chrome, title or progress bar. Each trailer starts with the matching MPA band card. Taps made while something plays are queued, so you can tap Intro and two trailers on the way in and sit down.

![The preshow buttons: Slides, then Intro, then two trailer buttons tapped while the intro plays; the trailers play back to back on the theater screen](img/preshow.gif)

**\* Bring your own clips.** No intros, trailers or slides come with KeyGrip. You fill a library folder yourself (see [The library](#libraryjson) below); the footage above is from the author's own library.

The usual order: tap **Slides** while people find their seats, then **Intro** for an old theater intro, then one or two trailers that suit the audience and the feature.

## What plays

| Button | Clips | Card before it |
|---|---|---|
| Slides | Still slides from the library's `slides/` folder, one clip per slide (the theater example makes each a 30-second still video that fades in from black and out to black; the deck loops for about 40 minutes). They play in a shuffled order that carries on where the last slideshow stopped. The slideshow replaces whatever is playing, and the next Intro or trailer tap cuts it off instead of waiting behind it. | none |
| Intro | Real theater-chain intros and policy trailers | none |
| G/PG | Trailers for G and PG films, and unrated animation or family films | Green band |
| PG-13 | PG-13 trailers | Green band |
| R/NR | R and NC-17 trailers, and films not rated yet | Green band, or the red band for red-band trailers |

The library can hold a different green card for all-audience trailers (`green_all`) and for the rest (`green_appropriate`). The author's library uses today's single MPA green card ("approved to accompany this feature") for both.

The next clip is the one played longest ago (never-played first), picked at random among ties, so taps don't repeat until the list runs out. The history is kept in `local/preshow-history.json`.

## Parts

1. **KeyGrip Player** (`server/devices/android_tv/player/`), a 20 KB Android app for the TV box. A black full-screen activity that plays a list of URLs back to back and then stays black (it closes itself after 20 minutes idle). It has no on-screen UI at all. It reports title, position and length through a media session, so the Streaming tab's seek bar and play/pause work on it. Back closes it; right or Next skips a clip.
   Install once: `adb -s <box> install -r keygrip-player.apk`. Rebuild with `build.py` (see its header).
2. **The `preshow` device** (`server/devices/preshow.py`) picks a clip, wakes the box and starts the player with the clip URLs.
3. **The server's `media` folders** serve the clips to the box, with byte ranges so the player can seek.
4. **The library**: a folder of clips plus `library.json`. The page only reads it, so any tool can fill it.

## Config

```json
"media": {"/media/": "D:/theater-media/library"},
"devices": [
  {"type": "preshow", "key": "show", "library": "D:/theater-media/library",
   "mediaUrl": "http://<this-computer>:8765/media/", "adb": "adb", "serial": "<box>:5555"}
]
```

`mediaUrl` is how the box reaches this server, so use the computer's network address, not `localhost`.

## library.json

```json
{
  "intros":   [{"id": "...", "file": "intros/regal-roller-coaster-abc.mkv", "chain": "Regal", "era": "1990s", "title": "..."}],
  "trailers": [{"id": "...", "file": "trailers/movie-xyz.mkv", "movie": "Movie", "rating": "PG-13",
                "bucket": "pg13", "red_band": false, "published": "2026-11-18"}],
  "bands_by_type": {"green_all": "bands/....mkv", "green_appropriate": "bands/....mkv", "red": "bands/....mkv"}
}
```

`bucket` is `g`, `pg13` or `r`. A clip whose file is missing is skipped, and the counts under the buttons only include clips that are on disk.

Files are Matroska (`.mkv`). The box decodes VP9, AV1 and H.264 in hardware, so the original YouTube video stream is kept as is. Audio is loudness-matched to -24 LUFS so intros, cards and trailers play at one level.
