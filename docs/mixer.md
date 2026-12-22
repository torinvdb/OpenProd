# Mixer and effects

![Mixer](media/mixer.png)

## Mix a group

Stop playback and use the output under a track name to route it to **Drums**, **Bass** or **Music**. Route the kick and hats to Drums, then play the loop and move the group fader. Watch its meter and solo the group to hear both tracks. Mute takes priority over solo.

Sends follow group level before the group insert. Existing return tails can ring out. Stop to change the insert or routing. Solo a group and export a mixdown to hear it through the master.

## Channels

Every track has a channel: effects, a filter, pan, a fader, two sends and a meter. The **Mixer** view (key 4) shows them all side by side; the session view shows a compact strip under each column.

| Control | Use |
| --- | --- |
| Fader | Level in dB |
| Pan | Left to right |
| A, B | Sends to the two return effects: A is a reverb, B a tempo-synced ping-pong delay |
| Track button | Turns the track off and on (mute) |
| S | Solo. Several tracks can be soloed |

## Effects

Add effects to a track from its device panel or from **Audio effects** in the browser. In the mixer, click **+ Effect** on a strip. Signal runs from the first to the last. **Chains** are ready-made sets, such as Lead vocal or Drum bus.

| Effect | Main controls |
| --- | --- |
| EQ | Four bands with frequency and width, low cut, high cut. Drag the points on the curve |
| Filter | Frequency, resonance, type (low, band, high), LFO amount and rate |
| Drive | Amount, tone, mix |
| Bitcrush | Bits, mix |
| Compressor | Threshold, ratio, attack, release, makeup, with its curve and gain reduction |
| Gate | Opening level, recovery time, closed level |
| Limiter | Ceiling, gain, release |
| Ducker | Dips this track each time the chosen track hits. Use the kick to make room for the bass |
| Delay | Time in beats, feedback, mix, ping-pong |
| Reverb | Size, damping, mix |
| Width | Narrower or wider, and mono below a frequency |
| Chorus | Rate, depth, mix |
| Phaser | Rate, frequency, sweep, feedback, mix |
| Tremolo | Speed in beats, amount, level or side to side |

**Plugin...** adds an effect made by someone else for browsers. See [Plugins](plugins.md).

Each effect can be turned off without losing its settings.

A compressor or limiter delays its track by 6 ms. OpenProd holds the other tracks back by the same amount, so everything stays in time.

## Sends

**A Reverb** and **B Delay** have their own strips. Set the size and tone of the shared reverb, and the time and repeats of the shared delay.

## Master bus

The master channel has a low and high shelf EQ, a glue compressor and a limiter with a ceiling. These shape the mix as you work. For a finished, loud master, use the [Master view](mastering.md).

## Automation

Volume, the channel filter, pan, both sends and most effect settings can be automated in the arrangement. See [Arrangement and automation](arrangement.md#automation).
