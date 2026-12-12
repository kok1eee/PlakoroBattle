// ステージは 16:9 の固定サイズで組み、画面に合わせて全体を拡大縮小する。
// 中身の px 指定はこの論理サイズが基準なので、画面が大きくても文字と余白の比率は変わらない。
const STAGE_W = 640;
const STAGE_H = 360;

function layoutStage() {
  const stage = document.getElementById('stage')!;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isPortrait = vh > vw;
  const availW = isPortrait ? vh : vw;
  const availH = isPortrait ? vw : vh;
  const scale = Math.min(availW / STAGE_W, availH / STAGE_H);
  stage.style.width = STAGE_W + 'px';
  stage.style.height = STAGE_H + 'px';
  stage.style.transform = `translate(-50%,-50%) ${isPortrait ? 'rotate(90deg) ' : ''}scale(${scale})`;
}

window.addEventListener('resize', layoutStage);

window.addEventListener('orientationchange', layoutStage);

layoutStage();
