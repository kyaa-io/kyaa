<p align="center">
  <a href="https://kyaa.io/?locale=en&utm_source=github&utm_medium=referral&utm_campaign=giwa-gasok&utm_content=readme-logo">
    <img src="apps/web/public/images/guest-home/kyaa-wordmark.svg" width="220" alt="Kyaa">
  </a>
</p>

<h3 align="center">From Followers to Fandom. From Fan Engagement to Assets.</h3>

<p align="center">
  Kyaa is a global fandom platform designed for creators with large followings who struggle to identify their true fans, empowering them to build and grow loyal fan communities through GIWA-powered Proof of Fandom while transforming fan engagement into lasting assets.
</p>

<p align="center">
  <a href="https://kyaa.io/?locale=en&utm_source=github&utm_medium=referral&utm_campaign=giwa-gasok&utm_content=readme-hero"><b>Live product: kyaa.io</b></a>
  &nbsp;·&nbsp; <a href="#demo">Demo</a>
  &nbsp;·&nbsp; <a href="#on-chain-giwa-sepolia">Contracts on GIWA</a>
  &nbsp;·&nbsp; <a href="README.ko.md">한국어</a>
</p>

<p align="center">
  <a href="https://docs.giwa.io/giwa-chain/en"><img alt="GIWA Sepolia, chain ID 91342" src="https://img.shields.io/badge/GIWA_Sepolia-91342-17191C?style=flat-square"></a>
  <a href="#on-chain-giwa-sepolia"><img alt="Contracts verified on the GIWA explorer" src="https://img.shields.io/badge/Contracts-Verified-1F8A4C?style=flat-square"></a>
  <a href="https://github.com/kyaa-io/kyaa/actions/workflows/dependency-audit.yml"><img alt="Dependency audit status" src="https://github.com/kyaa-io/kyaa/actions/workflows/dependency-audit.yml/badge.svg?branch=main"></a>
</p>

## Overview

Kyaa is a global fandom platform that records at least 12 fan activity types on GIWA and verifies true fans through NFT passports and stamps.

It serves creators and emerging artists seeking to identify loyal fans and monetize their fanbase, with fan access via social login and embedded wallets.

Kyaa turns fan engagement into assets and rewards, enabling communities and revenue through memberships, commerce, creator IP content, fan events and brand partnerships, driving real-world GIWA adoption.

> **Vision: Democratization of Fandom Business.** We want these opportunities to be accessible to independent creators and emerging artists worldwide.

## Demo

All screens below are the production service, captured on kyaa.io on Nov 29, 2026 (KST) without signing in.

<table>
  <tr>
    <td width="50%" align="center">
      <a href="https://kyaa.io/elina?locale=en&utm_source=github&utm_medium=referral&utm_campaign=giwa-gasok&utm_content=readme-demo"><img src=".github/assets/demo-fan-page.png" width="300" alt="Elina's creator fan page with fan verification, check-in stamps and Passport"></a><br>
      <b>Creator fan page</b><br>Verify your fan status, check in, post and collect stamps
    </td>
    <td width="50%" align="center">
      <a href="https://kyaa.io/guide/jjinfan?locale=en&utm_source=github&utm_medium=referral&utm_campaign=giwa-gasok&utm_content=readme-demo"><img src=".github/assets/demo-true-fan.png" width="300" alt="Guide to becoming a true fan with a nine-slot mission book"></a><br>
      <b>True fan mission book</b><br>Pass the fan quiz, then fill all 9 slots in the mission book to earn the true fan stamp
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="https://kyaa.io/passports?locale=en&utm_source=github&utm_medium=referral&utm_campaign=giwa-gasok&utm_content=readme-demo"><img src=".github/assets/demo-passport.png" width="300" alt="Fan Passport screen before sign-in"></a><br>
      <b>Fan Passport</b><br>Sign in to see your Passports, Fan Score and stamps
    </td>
    <td width="50%" align="center">
      <a href="https://kyaa.io/chemi/tarot?locale=en&utm_source=github&utm_medium=referral&utm_campaign=giwa-gasok&utm_content=readme-demo"><img src=".github/assets/demo-chemi-tarot.gif" width="300" alt="Animated daily tarot reading with Elina in the Chemi tab"></a><br>
      <b>Chemi tab (beta)</b><br>Daily tarot using creator IP with consent
    </td>
  </tr>
</table>

## Traction

As of **Nov 28, 2026 (KST)**.

| Metric | Value |
| --- | ---: |
| Registered users | 3,298 |
| Users with English set as their language | 80% |
| Weekly active wallets | 1,524 (1.6× the previous week) |
| Monthly active wallets | 2,445 |
| GIWA records | 15,546 |
| Fan Passport NFTs | 807 |
| Onboarded creators | 15 |

## What makes Kyaa different

| Strength | What it means |
| --- | --- |
| **Proof of Fandom** | True fans are identified by their actual fan activity and an NFT passport, not by follower counts or token holdings. |
| **On-chain Fan Data** | At least 12 types of fan activity are recorded on GIWA as verifiable fan data. |
| **Fandom as an Asset** | Ongoing activity connects to points, fan tiers and benefits. |
| **Creator IP Monetization** | Creator IP content is available in the Chemi tab as a beta feature. Paid content, memberships and commerce are on the [roadmap](#development-roadmap). |
| **Creator Growth** | A path from a creator's first true fans to an independent fan community. The 100 True Fans Challenge is [planned](#development-roadmap). |

## How Proof of Fandom works

```mermaid
flowchart TB
    A["Fan activity<br/>quiz · check-in · LIVE<br/>mission · comment · invite"] --> B["Kyaa server<br/>checks the activity"]
    B --> C[("Database<br/>activity · points · fan tier")]
    C --> D["Worker"]
    D --> E["ActionHub on GIWA<br/>EAS attestation"]
    E --> F["Fan Passport (ERC-721)<br/>Stamp (ERC-1155)<br/>soulbound"]
```

1. Fans sign in with Google, Apple or email. An embedded wallet is created for them, so they don't need a separate wallet app.
2. A fan passes a creator's fan quiz and receives a **Fan Passport** for that creator.
3. The server checks each activity and saves it to the database first. A worker then records it on GIWA through **ActionHub**. ActionHub writes an [EAS](https://docs.attest.org/) attestation and mints a Passport or Stamp if the activity qualifies for one.
4. Passports and Stamps are **soulbound**: they cannot be sold or transferred to another wallet.

<p align="center">
  <img src=".github/assets/credentials.png" width="820" alt="Artwork of the Fan Passport and five activity stamps">
</p>

### Recorded activity types

| ActionHub code | Activity |
| ---: | --- |
| 1 | Fan verification (quiz passed; Passport and stamp issued) |
| 2 | LIVE reservation |
| 3 | LIVE attendance |
| 4 | Mission completion |
| 5 | Survey submission |
| 6 | First reaction to a creator |
| 7 | Welcome mission |
| 8 | First comment for a creator |
| 9 | Invite completion |
| 10 | Daily check-in |
| 12 | Community stamps: **share** and **first clip** (two activity types) |

Code 11 (collectible claim) is defined in the protocol but has no production issuance contract yet. The definitions live in [`public-config.ts`](apps/web/server/onchain/public-config.ts).

## On-chain: GIWA Sepolia

Chain ID **91342** · [Explorer](https://sepolia-explorer.giwa.io). Source code for each contract below is verified on the explorer (checked Nov 29, 2026).

- **ActionHub** (ERC-1967 proxy): records fan activity<br>[`0xbd9991a26d0a0bf744ecdb8ad4f59f60a9132956`](https://sepolia-explorer.giwa.io/address/0xbd9991a26d0a0bf744ecdb8ad4f59f60a9132956)
- ActionHub implementation (`KyaaCommunityActionHub`): the logic behind the proxy<br>[`0x49a404904c350E60dC0ad09832D3408Bb719F188`](https://sepolia-explorer.giwa.io/address/0x49a404904c350E60dC0ad09832D3408Bb719F188)
- **Kyaa Fan Passport** (ERC-721): fan verification NFT<br>[`0xb6c5f48d770a732deb374226eda1e5be209b7ed4`](https://sepolia-explorer.giwa.io/address/0xb6c5f48d770a732deb374226eda1e5be209b7ed4)
- **Kyaa Stamp** (ERC-1155): activity stamps<br>[`0x527a70c0f7cf129650dc282b709327c5958a4ccf`](https://sepolia-explorer.giwa.io/address/0x527a70c0f7cf129650dc282b709327c5958a4ccf)

How they connect:

- ActionHub holds the minter role on both the Passport and Stamp contracts. Both contracts are administered by a timelock with a 48-hour minimum delay.
- Attestations use the GIWA [EAS predeploy](https://sepolia-explorer.giwa.io/address/0x4200000000000000000000000000000000000021).
- Passports and stamps previously issued under the ByUs name retain their original contracts, names and addresses. The full list is in [`public-config.ts`](apps/web/server/onchain/public-config.ts).

**What goes on-chain:** the fan's wallet address, activity type, creator and campaign identifiers (public page names are registered on-chain), day, an evidence hash and the issued credential references.
**What stays off-chain:** profiles, posts, quiz answers, points and benefit delivery. The worker refuses to generate NFT metadata that contains fields such as email, nickname, real name, phone number or wallet address.

## Architecture

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/architecture-dark.svg">
    <img src=".github/assets/architecture.svg" width="820" alt="Kyaa architecture on AWS: fans reach the Next.js app on Amazon ECS with Fargate through Amazon CloudFront and AWS WAF, with Privy for login. Data goes through PostgREST to Amazon RDS for PostgreSQL and media to Amazon S3. Workers on AWS Lambda connect PostgREST, IPFS and GIWA Sepolia.">
  </picture>
</p>

<details>
<summary>Text version</summary>

```mermaid
flowchart TB
    Fan["Fan (web browser)"] --> Edge["Amazon CloudFront + WAF"]
    Edge --> Web["Next.js app and server API<br/>Amazon ECS on Fargate"]
    Fan -. "social login<br/>embedded wallet" .-> Privy["Privy"]
    Web -. "verifies sessions" .-> Privy
    Web --> REST["PostgREST"]
    REST --> DB[("Amazon RDS<br/>PostgreSQL")]
    Web --> S3[("Amazon S3<br/>media")]
    Workers["Workers on AWS Lambda"] <--> REST
    Workers --> IPFS["IPFS metadata"]
    Workers <--> GIWA["GIWA Sepolia<br/>ActionHub · Passport · Stamp"]
```

</details>

<sub>Product names and logos are trademarks of their respective owners; their use does not imply endorsement. Vercel, the Vercel design, Next.js and related marks, designs and logos are trademarks or registered trademarks of Vercel, Inc. or its affiliates in the US and other countries. The [IPFS logo](https://github.com/ipfs-inactive/logo) is licensed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).</sub>

The database is the source of truth for activity, points and eligibility. GIWA is the public ownership and verification layer. Mint jobs are leased and retried safely: the worker saves the signed transaction before broadcasting it, so a retry resends the same transaction instead of minting twice ([worker notes](apps/worker/README.md)).

## Tech stack

| Layer | Technology |
| --- | --- |
| Web | Next.js 16, React 19, TypeScript |
| Login and wallet | Privy (social login, embedded EVM wallet) |
| Chain | GIWA Sepolia, viem, Ethereum Attestation Service |
| Contracts | Solidity 0.8.28, Foundry, OpenZeppelin |
| Data | PostgreSQL (Amazon RDS), PostgREST, SQL migrations |
| Infrastructure | AWS: ECS Fargate, CloudFront, WAF, S3, Lambda, CloudFormation |
| NFT metadata | IPFS |

## Repository map

| Path | Contents |
| --- | --- |
| `apps/web` | Product web app and server API |
| `apps/worker` | On-chain records, credential minting and notification workers |
| `apps/stage-console` | Presentation console for offline events |
| `contracts` | Solidity contracts and Foundry tests |
| `supabase/migrations` | PostgreSQL schema, functions and permissions |
| `infrastructure/aws` | AWS CloudFormation templates and deployment notes |
| `scripts` | Build, verification and deployment tools |
| `release-notes` | User-facing change notes |

The `supabase/` folder name dates from the project's first database host. The production database now runs on Amazon RDS.

## Getting started

You can run the contract tests and the worker checks **without any secrets**. Requirements: Node.js `24.13.1` (see `.nvmrc`), npm 11 and [Foundry](https://www.getfoundry.sh/introduction/installation).

```bash
git clone --depth 1 https://github.com/kyaa-io/kyaa.git
cd kyaa

# Smart contracts
(cd contracts && forge test)

# Workers and web type check
npm ci
npm run typecheck --workspace @byus/worker
npm test --workspace @byus/worker
npm run build --workspace @byus/worker
npm run typecheck
```

Three GIWA fork tests are skipped by default because they need extra configuration.

Running the full web app also needs your own Privy app and database. Start from [`apps/web/.env.example`](apps/web/.env.example), save your values to `apps/web/.env.local` (ignored by Git), then run `npm run dev --workspace @byus/web`. Internal package names still use the earlier `@byus` scope.

## Security

- Protected requests are verified again on the server; the browser has no direct access to private tables.
- Passports and Stamps are soulbound.
- NFT metadata is checked for personal data fields before publication.
- Relayer, database service and IPFS credentials stay in server and worker environments.
- GitHub secret scanning, push protection and private vulnerability reporting are enabled on this repository.
- **The smart contracts have not been audited yet. A CertiK AI security audit is planned for Phase 4.**

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Development Roadmap

**Shipped:** ActionHub, Fan Passport and Stamp deployed on GIWA Sepolia (September 2026, first record on Sep 13) · Chemi tab beta (Nov 23, 2026).

The items below are **planned** and have not been released.

| When | Plan |
| --- | --- |
| December 2026 | Paid creator IP content in the Chemi tab, lucky draw |
| Phase 4 | CertiK AI security audit |
| Q1 2027 | First 100 True Fans Challenge, original YouTube content, mileage top-ups, rewarded ads |
| Q2 2027 | Fan membership, digital cards, fan meeting tickets, a US fan meeting |
| Q3 2027 | Brand and local government campaigns, wider reach through offline events |

## Team

**Team Kyaa (SallyLab Inc.)**

| Name | Focus |
| --- | --- |
| Jaeyoung Kim | Business development and offline mass adoption; Korean content production and large-scale events |
| Boseok Kim | Product and technology |
| Jongho Kim | Platform operations and IP strategy |

| Collaborators and advisor | Role |
| --- | --- |
| Jisoon Lim, former HYBE tech lead | Research on AI-powered creator IP content |
| Pyeongan Jeon, film director who studied at Columbia University | Creative content collaboration |
| Hyukjun Kwon, former CEO of NHN Entertainment | Technical advisor on scalability, reliability and security |

## License

The source code is publicly viewable for evaluation and collaboration. Copyright © 2026 SallyLab Inc. All rights reserved. See [LICENSE](LICENSE).
