# メダルの寸法・物理モデルの調査と計測

今の仕様は [specs/medals](../specs/medals.md)。計測は条件と日付（すべて 2026-12-15）を併記した当時の値。

## 寸法と機構の資料

|資料|使ったこと|
|---|---|
|[平成18年度標準技術集](https://dl.ndl.go.jp/view/prepareDownload?contentNo=106&itemId=info%3Andljp%2Fpid%2F1249341#page=1)（検索の抜粋）、[オクトの仕様](https://octy.co.jp/development/faq.html)|直径25 mm・厚さ1.6 mm。材種は複数ある。質量は未確認|
|[旭精工 PH-1000](https://www.asahiseiko.com/product/98/)|25 mmで最大約11枚/秒。機内の収容数は受け皿の容量と別|
|公開公報：[受け皿への集中](https://patents.google.com/patent/JP2007319302A/ja)・[箱への移動](https://patents.google.com/patent/JP2007082847A/ja)|課題の参考だけ|
|写真（閲覧のみ）：[ステンレスの山](https://www.a-slot.com/SHOP/option75.html)、[使用済みの接写](https://www.ebay.com/itm/266336092976)、[積層した側面](https://paypayfleamarket.yahoo.co.jp/item/z102440186)|外周の光沢、くぼんだ地、細傷、接触影|
|[Rapier 接触](https://rapier.rs/docs/user_guides/javascript/advanced_collision_detection_js/)、[Three.js 金属材質](https://threejs.org/docs/pages/MeshStandardMaterial.html)|実装の参照|

## 調査した方式

|資料|採用・見送りの判断|
|---|---|
|[Rapier CCD](https://rapier.rs/docs/user_guides/javascript/rigid_body_ccd/)・[反復](https://www.rapier.rs/docs/user_guides/javascript/rigid_body_solver_settings/)|最も速い時は厚さより1ステップの移動距離が大きい。射出中の円盤に連続衝突判定を使う。反復数は同じ条件で比較。導入版は0.12.0のため新しい版のAPIの存在は前提にしない。|
|[PhysX 接触距離](https://nvidia-omniverse.github.io/PhysX/physx/5.7.0/docs/AdvancedCollisionDetection.html)|接触を探す距離と静止時の距離を分ける。予測距離は速度と刻みから求め、接近しない隣接メダルまで動かさない。|
|[Rapier 睡眠](https://www.rapier.rs/docs/user_guides/javascript/rigid_body_sleeping/)・[Jolt PhysicsSettings](https://github.com/jrouwe/JoltPhysics/blob/master/Jolt/Physics/PhysicsSettings.h)|接触で再始動するため大きな山では連鎖しやすい。Joltの複数点判定を参考に、中心と回転による外周の移動を評価する。固定した円盤も衝撃と支持喪失で動的に戻す。|
|[MuJoCo 接触モデル](https://mujoco.readthedocs.io/en/3.3.5/computation/)・[Bullet の摩擦拘束](https://github.com/bulletphysics/bullet3/blob/master/src/BulletDynamics/ConstraintSolver/btSequentialImpulseConstraintSolver.cpp)|接線方向の滑りと、接触法線まわりのねじり、転がりは別。空中にも一定の強い角減衰を掛けると回転が失われる。接触時だけ抵抗を大きくする近似を使う。厳密な面圧分布は未測定。|
|[Box2D Solver2D](https://box2d.org/posts/2024/02/solver2d/)・[Small Steps in Physics Simulation](https://mmacklin.com/smallsteps.pdf)|反復回数と時間分割を区別する。2DやXPBDの結果をRapierでの保証とせず、既存の1/240秒を基準に実測する。|
|[Fix Your Timestep](https://gafferongames.com/post/fix_your_timestep/)|描画間隔をそのまま積分に使わない。残り時間で前後の位置と姿勢を補間。長い休止後に一度に追い付こうとせず、1描画の更新量には上限を設ける。|

## 比較条件
1枚目の落下、45枚を90ms間隔で射出後の静止、1枚追加時の既存メダルの移動、60枚時の収容を区別する。実時間性能は機器と描画の有無に依存する。実測映像から回転・跳ね返りを同定できていないため、挙動を実物と同等と断定しない。静止した円盤を固定する前は、45枚静止後の1枚追加で41枚が0.05 mmを超えて動いた（反復数を増やしても35枚）。

## 静止と追加払い出しの計測

`node tools/medal-check.ts` で描画なし、10 msごとに更新。静止は先頭の射出から更新不要になるまで。10秒時点で1枚追加し、続く1秒間に中心が一度でも0.05 mmを超えて移動した既存の枚数と最大変位を計測。上限60枚では表層の1枚を取り除くので、追跡するのは残った59枚。

|初期枚数|静止まで|移動した枚数|最大変位|
|---:|---:|---:|---:|
|18|2.29秒|5|4.62 mm|
|45|4.74秒|8|2.28 mm|
|60|5.64秒|11|1.68 mm|

- 39本のリブを個別に衝突させる試作は接触点が増えて不安定になった。床は頂面を結ぶ平面で近似し、前縁と左右の曲面は短い壁に分割。底面からの強制的な押し戻しも採用しない。
- 接触点の法線方向の接近速度で再始動を判定。45枚で閾値を0.15、0.18、0.22、0.26、0.30 m/sに変えた時、移動枚数は16、13、9、9、8。最大変位も考慮して0.30を採用。弱い衝撃を無視し得る。移動枚数には自然な押し出しも含み、振動量そのものではない。
- 重力9.80665 m/s²、固定刻み1/240秒、均質円盤の慣性を使用。6 g、射出位置と速度、摩擦と反発、角減衰、150 msごとの静止判定閾値は仮値。床溝に縁が掛かる挙動や微小な食い込み、実機映像との一致は未検証。次は高速度撮影で出口の姿勢・初速、初回衝突前後の速度、滑走距離を測り、別条件で再検証する。

## 接触中の微振動の計測

45枚を90 ms間隔で払い出し、120 Hzで6秒間観測。中心と局所座標の外周1点の高さを追跡し、接触時に上下動が反転し、前後の移動がともに0.25 mm未満なら短い方を加算。全枚数の累積であり、1枚の振幅ではない。自然な揺り戻しも含む指標。test/medal-physics.test.ts に回帰検査を追加。

- 変更前の中心96.39 mm、外周72.68 mmに対し、480 Hz・3反復は90.54 / 65.04、240 Hz・8反復は98.72 / 70.18。20角柱近似は154.86 / 119.53で見送り。
- 240 Hz・6反復の円盤を維持し、低速接触が8ステップ連続し、その間の開始姿勢からの中心移動と回転由来の外周移動の合計が0.7 mm以内なら早期静止。71.39 / 39.24 mmに減少。閾値は調整値。緩慢な滑りを止める可能性がある。
- node tools/medal-check.ts の18/45/60枚は2.45/4.29/6.39秒で静止。追加時の移動は6/6/10枚。45枚での最大変位は2.28から8.36 mmに増加。堆積形状が異なるため単発の大移動と接触振動を分けて評価する。

## 回収点の予備計測

上限を320枚に変え、90 ms間隔、10 ms更新、射出IDの開始0・37・111で計測。固定円盤の中心の最高点は140枚時に33.9・34.7・34.6 mm、初めて37 mm以上になったのは150・160・150枚。前壁の上端は39 mm、射出の中心は47 mm。中央の山頂は縁からの越流そのものではない。傾きと未静止分の余裕を取り、140枚を回収点にした。実物の収容数は未知。

## 回収を入れた後の計測

`node tools/medal-check.ts --capacity`。18・45・60枚の静止は2.45・4.29・6.39秒、追加時の移動は6・6・10枚。240枚で回収192、残り48、未静止0、範囲外0。範囲外は10 msごとの中心座標による検査で、微小な食い込みは見ていない。
