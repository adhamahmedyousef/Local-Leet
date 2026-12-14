# Local-Leet++

See where you rank in your country on LeetCode, then compare your longest streak with other contestants locally and worldwide.

**[Add to Chrome](https://chromewebstore.google.com/detail/mcdcamcciennnopnoelppbipmbolkame)** · [Community impact](#community-impact) · [How it works](#how-it-works) · [Privacy](PRIVACY.md)

Created and maintained by [Adham Ahmed Yousef](https://github.com/adhamahmedyousef) · Built by [VoidHub](https://voidhub.co) · [AGPL-3.0-only](LICENSE)

Independent of LeetCode.

## Country contest rankings

A global rank of **98,402** can mean **206th out of 1,462** ranked accounts in Egypt. Open your profile or another contestant’s to see both numbers side by side.

![LeetCode contest profile showing global rank 98,402 and local rank 206 in Egypt](docs/images/01-Country-Rank-Profile.png)

On **Contests**, choose **Local Ranking** to explore a country. When available, the board starts with your declared country. Switch countries or select **Show more** to compare ratings and open profiles.

<details>
<summary>View the country leaderboard</summary>

![Country selector and local standings on the Contests page](docs/images/02-Country-Leaderboard.png)

</details>

## All-time max streak rankings

A streak measures consistency across days. Click **Local** or **Global** beside **All-time max streak** to jump straight to the profile’s position. Search by username to see how other contestants compare.

![A 656-day maximum streak ranked fifth locally and 1,532nd globally](docs/images/03-Max-Streak-Profile.png)

<details>
<summary>View the searchable streak leaderboard</summary>

![Max streak standings with username search and the selected profile highlighted](docs/images/04-Max-Streak-Leaderboard.png)

</details>

## Community impact

**Five days in the top two on LeetCode Discuss.** I tracked the country rankings announcement at **#1 for two days**, then **#2 for three consecutive days** after LeetCode’s official [2026 Rewind](https://leetcode.com/discuss/post/8641764/2026-rewind-commit-your-year-build-your-opgnw/) took first place.

On December 14, 2026, **both Local-Leet++ posts were in the top five at once**. Country rankings held #2 and max streak rankings reached #5.

![Country Rankings placed first for two days and second for three days. On December 14, Local-Leet++ held spots 2 and 5.](docs/images/trending-five-days.png)

[View the original December 14 Trending screenshot](docs/images/trending-2026-12-14.jpg)

| LeetCode Discuss | Published | Trending on Dec 14 | Views | Comments |
| --- | --- | ---: | ---: | ---: |
| [Country rankings](https://leetcode.com/discuss/post/8640023/introducing-local-leet-see-your-leetcode-yhef/) | Dec 9 | #2 | 1,562 | 13 |
| [Max streak rankings](https://leetcode.com/discuss/post/8643941/introducing-max-streak-rankings-on-leetc-rk2n/) | Dec 12 | #5 | 389 | 3 |

The December 14 post screenshots below show **1,951 combined views** at capture time. The Chrome Web Store listed **77 users** and a **5.0 average from 3 ratings** on December 14. Views count visits to the posts, so one person can contribute more than once.

<details>
<summary>See the two Discuss posts and Chrome Web Store figures</summary>

![Country ranking announcement with 1,562 views and second place in Trending](docs/images/country-discussion.png)

![Streak ranking announcement with 389 views and fifth place in Trending](docs/images/streak-discussion.png)

![Chrome Web Store showing 77 users and a 5.0 average from three ratings](docs/images/chrome-store.png)

</details>

## How it works

The [December 13, 2026 snapshot](https://adhamahmedyousef.github.io/Local-Leet/snapshots/0b9f1c59ed19d95b45ff46760a646869d59684c00b4852013a8749778f767aab/metadata.json) indexed **895,238 contestants** and covered **218 country and region codes**. **875,846 accounts** had streak data. These figures describe ranking coverage, separate from extension usage.

1. **Compute country ranks once.** LeetCode supplies the global order. A single pass increments a counter for each declared country and records each contestant’s rank in **O(n)** time.
2. **Load a small part of the index.** A username hash selects one of 256 compressed files. After downloading, decompressing and parsing that file, a profile lookup takes **O(1) on average**.
3. **Keep streak coverage explicit.** Only accounts with available streak data enter the streak tables. Local standings also require a declared country. This explains why the two leaderboards can show different totals.
4. **Refresh daily.** [GitHub Actions](https://github.com/adhamahmedyousef/Local-Leet/actions/workflows/refresh.yml) validates snapshots before publishing to GitHub Pages. Chrome checks hourly for new data. No reinstall is needed.

Rankings reflect a saved snapshot and can lag behind live profiles. A missing country displays as **—**. [Data collection and validation](docs/data.md)

## Development

The [Chrome Web Store build](https://chromewebstore.google.com/detail/mcdcamcciennnopnoelppbipmbolkame) and [GitHub release v0.3.6](https://github.com/adhamahmedyousef/Local-Leet/releases/tag/v0.3.6) contain the same extension code. For manual installation, download the release ZIP and follow the [setup guide](docs/extension.md).

```sh
npm ci
npm test
python -m unittest discover -s tests -q
python scripts/build-extension.py --from-release
python scripts/verify-extension.py
```

[Setup guide](docs/extension.md) · [GitHub releases](https://github.com/adhamahmedyousef/Local-Leet/releases) · [Report a bug](https://github.com/adhamahmedyousef/Local-Leet/issues)

## License and contributions

The project software on this branch is open source under the [GNU Affero General Public License v3.0 only](LICENSE). You can use, modify and redistribute it, including commercially, under the license terms. Preserve the [author and VoidHub credits](NOTICE) and clearly mark modifications.

If you distribute a covered build, provide its corresponding source as the AGPL requires. If you modify the program and users interact with your version remotely over a network, offer those users the corresponding source under section 13.

The [trademark policy](TRADEMARKS.md) explains how to identify independent forks. Third-party material and ranking data are outside the software license. The original v0.3.6 ZIP and earlier packages retain their bundled licenses. Use this branch for the AGPL source and build instructions.

[Contributions are welcome](CONTRIBUTING.md). Report a reproducible ranking discrepancy, suggest a test case or submit a focused pull request.
