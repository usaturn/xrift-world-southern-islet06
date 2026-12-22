# 南の小島（XRift ワールド）

真っ白な雲が流れる青空の下、波が寄せては返す小さな南の島です。波をかぶった砂は黒く濡れ、時間をかけて乾いていきます。

![島の浜辺](public/thumbnail.png)

## 評価記録

- **目的**: AI モデルの評価
- **プロンプト**: [制作時の指示全文](#制作時のプロンプト)
- **作業内容**: 島 01〜05 の実装を調べて計画を立て、汀線からの距離を共通の座標にして、波・遡上・濡れて黒くなる砂・波音・蟹の動きを同じ時計で連動させた。ヤシ・草木・蟹・海鳥・貝・瓶はコードで生成し、空・砂・岩・流木などは Poly Haven の CC0 素材を軽量化して使った。ヘッドレスブラウザーの画像を見ながら光量・波・砂・小物を調整し、PC の歩行とタッチ端末の表示を確認した。開発ページで VR に入ると落ちる問題と、開発用のコードがビルドに混ざって `xrift check` で弾かれる問題も直した
- **成果物**: XRift ワールド「AI Slop 南の小島 Opus5.6」、ワールド本体（[`src/`](src/)、[`public/`](public/)）、素材の加工スクリプト（[`scripts/assets/`](scripts/assets/)）、[PR #6](https://github.com/usaturn/xrift-world-southern-islet06/pull/6)
- **作業時間と内訳**: [44分24秒](#作業時間と内訳)
- **コーディングエージェント名**: Claude Code
- **AI モデル名**: Opus5.6
- **利用枠消費量**: Claude Pro プラン週間利用枠 2%

### 制作時のプロンプト

```text
https://github.com/usaturn/xrift-world-southern-islet06 下記要件で XRift のワールドとして南の国の小さい島を作成してください。
- 全てリアルな表現を目指す
- 真っ白な雲が浮かぶ青空
- 濡れたところは黒くなる砂浜
- 砂浜にありそうなオブジェクト（リアルなヤシの木、蟹、貝殻やガラス瓶など）
- 打ち寄せては返す波
- 動く要素があるオブジェクトは自然に動かす
- 出来る限り緻密な表現をする
- 十分に時間をかけて、しっかりとした計画をたてる
- こちらから指示はしないので commit、push は自由に実行する
- 途中で止めずに完成させて開発サーバを起動する
```

### 作業時間と内訳

2026年12月22日（日本時間）に、指示を受けてから完成を報告するまでを、セッションの記録の時刻から集計しました。この評価記録の追加とマージは含みません。

| 工程 | 時間帯 | 所要時間 |
| --- | --- | ---: |
| 過去の島と開発環境の調査、素材選び、計画 | 20:18:50〜20:24:44 | 5分54秒 |
| 素材の加工、島の形・砂・海・空の実装 | 20:24:44〜20:32:42 | 7分58秒 |
| ヤシ・草木・漂着物・蟹・海鳥・音の実装 | 20:32:42〜20:44:10 | 11分28秒 |
| 読み込みの短縮、波と蟹の調整、歩行・タッチ・VR の確認と修正 | 20:44:10〜20:57:53 | 13分43秒 |
| サムネイルと README の作成、一括検証、ビルドの修正 | 20:57:53〜21:00:35 | 2分42秒 |
| 秘密検査、push、PR 作成、開発サーバーの起動と最終確認 | 21:00:35〜21:03:14 | 2分39秒 |

## 見どころ

- **波と砂**: 沖から来た波が浅瀬で立ち上がって砕け、泡の網を残して砂浜を上り、引いていきます。波ごとに届く距離が違い、濡れた跡の濃さも変わります。
- **空**: 実写の空の雲が、風の向きへゆっくり流れます。同じ空が海面・濡れた砂・ガラス瓶に映ります。
- **ヤシ**: 小葉を 1 枚ずつ作った 16 本が、島を渡る風に合わせて幹・葉・小葉の順にしなります。
- **蟹**: 砂を口へ運び、横歩きし、波が来ると逃げます。人が近づくと巣穴に隠れ、離れるとまた出てきます。
- **漂着物**: 二枚貝・巻貝・タカラガイ・ヒトデ・カシパン・サンゴ、手紙の入った瓶、波に漂う瓶、流木、海藻、ヤシの実があります。
- **音**: 波音は目の前の波と同じ時計で合成しています。林に入ると葉擦れの音が大きくなります。

## 動かす

```bash
npm ci
npm run dev
```

表示された `Local:` の URL を開きます。画面をクリックして視点を動かし、W / A / S / D で歩きます。スマートフォンでは画面のスティックを使います。音は最初の操作の後に鳴り始めます。沖は腰の深さで止まります。

## 仕組み

島は「中心からの角度ごとに汀線が 1 つある形」にし、汀線からの距離 `d` を全体の共通の座標にしています。

| ファイル（`src/world/`） | 役割 |
| --- | --- |
| `shore.ts` | 島の形、地面の高さ、波・遡上・濡れの式。TypeScript 版と GLSL 版があり、変えるときは両方をそろえる |
| `Shore.tsx` | 砂と海のシェーダー、歩ける地面、沖の見えない壁 |
| `Sky.tsx`・`shared.ts` | 空、日光、影、環境光、共有の時刻と風 |
| `layout.ts` | スポーン地点、ヤシの位置、植生の範囲 |
| `palm.ts`・`Palms.tsx`・`Plants.tsx` | ヤシ、低木、草、グンバイヒルガオ |
| `shells.ts`・`Strand.tsx`・`Bottles.tsx` | 貝、岩、流木、海藻、瓶 |
| `crab.ts`・`Crabs.tsx`・`Birds.tsx`・`Sound.tsx` | 蟹、アジサシ、音 |

- 時刻などの uniform は `shared.ts` の `U` を全マテリアルが参照します。React Three Fiber 9.6 以降は JSX で渡した uniform をコピーし、XRift 上で波が止まるため、シェーダーのマテリアルは JSX で書かず命令的に作ります。
- タッチ端末（`LOW`）では、格子・葉・影・小物の数を減らします。
- `http://localhost:5173/?cam=x,y,z,yaw,pitch,秒` を開くと、固定カメラの画像を `window.shots` に撮ります。`;` で区切ると複数の視点を続けて撮れます。

## 素材

空・地面・岩などは [Poly Haven](https://polyhaven.com/) の CC0 素材を加工したものです。ヤシ・蟹・貝（クモガイ以外）・瓶・泡・水面・音はこのリポジトリのコードで作っています。

| 用途 | 素材 |
| --- | --- |
| 空 | [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) |
| 砂 | [Coast Sand 01](https://polyhaven.com/a/coast_sand_01)、[Sand 03](https://polyhaven.com/a/sand_03)、[Aerial Beach 01](https://polyhaven.com/a/aerial_beach_01)、[Shell Floor 01](https://polyhaven.com/a/shell_floor_01) |
| ヤシの幹 | [Palm Tree Bark](https://polyhaven.com/a/palm_tree_bark) |
| 岩・小石 | [Boulder 01](https://polyhaven.com/a/boulder_01)、[Namaqualand Boulder 02](https://polyhaven.com/a/namaqualand_boulder_02)、[Namaqualand Stones 01](https://polyhaven.com/a/namaqualand_stones_01) |
| 流木 | [Dead Tree Trunk 02](https://polyhaven.com/a/dead_tree_trunk_02)、[Dry Branches Medium 01](https://polyhaven.com/a/dry_branches_medium_01) |
| クモガイ | [Lambis Shell](https://polyhaven.com/a/lambis_shell) |

加工の手順は `scripts/assets/`（`textures.py`・`recolor.py`・`models.py`）にあります。元の素材は、テクスチャを `tex/<名前>_<種類>.jpg`（2k）、モデルを `mdl/<名前>/`（1k の glTF）、空を `sky.hdr`（8k）として置きます。

## agent-workspace での開発

このリポジトリは [usaturn/agent-workspace](https://github.com/usaturn/agent-workspace) の `repo-create` の `xrift-world` profile で、XRift の公式テンプレートから作りました。テンプレートの説明は `TEMPLATE.md` にあります。開発は agent-workspace の登録プロジェクトとして行い、登録後は agent-workspace の `.agents/projects/xrift-world-southern-islet06.md` の規則を、このリポジトリの `AGENTS.md`・`CLAUDE.md` より優先します。

- リポジトリ: `usaturn/xrift-world-southern-islet06`。XRift のプロジェクト名（`package.json` など）: `xrift-world-southern-islet06`（XRift CLI は小文字の英数字とハイフンの名前しか受け付けないため、リポジトリ名から作りました）
- テンプレートと版: `scripts/template-assets.json` の `template` と `cli`
- 検証入口: `./scripts/verify.sh`（空白の検査、テンプレートの資産の確認、依存の導入、型チェック、`dist/` を消してからのビルド、`xrift check`。警告も失敗にする）。npm への接続が必要で、XRift の認証は不要
- 開発サーバー: `npm ci` の後に `npm run dev`。表示された `Local:` の URL を開き、Ctrl-C で止める

### テンプレートの資産

テンプレートの版は `scripts/template-assets.json` に記録しています。サムネイルはこのワールドの画像に差し替え、使わない `tokyo-station.jpg` は一覧から外しました。`node scripts/template-assets.mjs restore` は島専用の素材を復元しないので、欠けたファイルは Git の履歴から戻します。
