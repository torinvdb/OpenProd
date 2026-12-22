# Mastering

The Master view finishes a track: it sets the loudness, balances the tone and stops the peaks from clipping. It runs in your browser; nothing is uploaded.

![Master view](media/master.png)

## Master your project

1. Open **Master** (key 6).
2. Press **Use this project**. The arrangement is rendered with all automation.
3. Pick a loudness target, or add a reference track (below).
4. Press **Master it**.
5. Compare with **Original** and **Master**. The two waveforms show the whole song before and after, on the same scale. The numbers give loudness (LUFS) and true peak (dBTP), and the EQ curve shows what was changed.
6. Press **Export** for a file, or **Send to DJ library** to analyse it and mix it in the DJ view.

You can also drop any audio file onto **Your mix** to master something made elsewhere.

## Loudness targets

| Target | Use it for |
| --- | --- |
| Streaming (-14 LUFS) | Spotify, YouTube, Tidal, most platforms |
| Apple Music, podcasts (-16) | Apple Music and spoken word |
| Loud streaming (-11) | Dense electronic music that should not get turned up |
| Club (-9) | DJ sets and club systems |
| Club, very loud (-7) | Only when you need to match very loud tracks |

Platforms turn loud tracks down, so louder than -14 mostly buys you less dynamics on streaming. For DJ use, -9 sits well next to commercial club music.

## What the master chain does

In order:

1. A 22 Hz high-pass removes DC offset and rumble nobody can hear.
2. Tone: with a reference, the EQ match below. Without one, a broad correction toward the average tilt of finished masters, at most 3 dB either way.
3. Mono bass: below the frequency you set, the stereo side signal is removed, so the low end stays centered for club systems and vinyl.
4. Glue: a gentle stereo-linked bus compressor that takes up to about 3 dB off the loud passages.
5. A soft clipper rounds off the top of drum transients.
6. A true-peak limiter with 5 ms look-ahead. It measures peaks between samples, ramps the gain down smoothly and releases faster after a single hit than during a long loud passage.

The result panel shows how much the glue and the limiter worked. If the limiter takes off more than a few dB on average, lower the target or turn the loudest parts down in the mix.

| Control | What it does |
| --- | --- |
| Tone | How far to move toward the neutral tonal balance (no reference only) |
| Glue | How hard the bus compressor works. 0% turns it off |
| Mono bass | Frequency below which the low end is made mono. Off by default |

## Reference matching

Add a finished song you want yours to sound like under **Reference track**. OpenProd measures the reference's tonal balance (mid and side separately), width and loudness, and moves your mix toward it.

| Control | What it does |
| --- | --- |
| Match | How much of the EQ difference to apply (0 to 100%) |
| Ceiling dBTP | Highest allowed true peak. -1 dBTP is safe for streaming codecs |
| Width | Stereo width of the result |

## Tips

- Leave headroom in the mix: peaks around -6 dB before mastering give the limiter room.
- Mono your bass: keep kick and bass centered, use the EQ low cut on pads and reverbs.
- Check the master on a phone speaker and on headphones, then adjust the mix, not the master.
