---
id: n_h5ndaw
type: idea
title: A phone that finds no grndwrk on the Wi-Fi gets no way to connect
topic: comments
page: Feedback
screen: p_j1tlc8
altitude: 2
links: [n_gbie6k]
status: settled
created: 2026-12-01
by: Måns Brengesjö
built: 2026-12-01
summary: "Built, not committed: type the Mac's address when the search finds nothing, on Android and iOS."
---
With `grndwrk --lan` running, an Android phone in a colleague's project never offered to pair or to enter the code, while the iPhone did. The phone offers pairing only once it has found a grndwrk that answers. When the search finds nothing, it stays Not connected with no way forward.

On a Pixel on the office Wi-Fi, the search found no adverts while the Mac advertised two, and ordinary connections from the phone to the Mac got through. So the network drops the search's multicast. iOS would be stuck the same way on such a network.

## Thread

**Claude** · 2026-12-01
Built (not committed yet): when nothing is found, the long-press menu has Connect with the Mac's address, and tapping Not connected in the comments list opens the same. You type the address `grndwrk --lan` prints after "Phones on this network can send comments". The phone keeps it and tries it before searching, then pairing goes on as usual (Allow in the map, or the code). Forget in the same dialog takes it away. Android and iOS both; `--lan`'s start lines now say this too.

To test:
1. On the Mac, run `grndwrk --lan` in the project and note the address after "Phones on this network can send comments". [agent: ran a test map with --lan on port 7850; it printed http://10.0.100.238:7852 and the new line about typing the address]
2. On the Android phone on the office Wi-Fi, open the app. Long press the grndwrk button: it says Not connected, No grndwrk found on this Wi-Fi. [agent: the sample app on a Pixel (Android 17) on the office Wi-Fi logged "Search found no adverts", State Offline]
3. Tap Connect with the Mac's address and type that address, with or without http://. [automated: LinksTest.readsATypedAddress and refusesWhatIsNoTypedAddress; the same cases checked against the iOS code]
4. The phone connects to the project and asks to be allowed: Allow in the map, or enter the code from the terminal. [agent: with the address saved on the Pixel, the log said "Using the typed address http://10.0.100.238:7852" and State NeedsCode for the test map; the pairing question itself was not seen, since the phone was locked]
5. Send a comment: it arrives in the map.
6. Long press, Connect with the Mac's address, Forget: the phone searches again.
7. The same on an iPhone on that Wi-Fi.
