# 善功的花：把使用者畫的花圖去背，存成 images/flowers/ 底下的 WebP。
# 原圖是使用者提供的「Daily Devotion Tracker: Flower Pot Concept」那一張（1500×2000），
# 用第一排四張卡片上的花：玫瑰經、慈悲串經、讀經、九日敬禮。原圖不放在這裡。
#
#   用法：python3 scripts/cut-flowers.py 原圖.jpg images/flowers
#   需要 Pillow、numpy、scipy
#
# 做法：卡片的底色是均勻的米白色。離底色明顯的地方（輪廓、花瓣）是實心；被輪廓包住、
# 顏色又不是底色的洞（白色的花瓣）補成實心，和底色一樣的洞（念珠圈住的空隙）留著透明。
# 其餘照「顏色轉透明」給柔和的邊。慈悲串經那朵花的光暈改畫成一圈淡金色的光。
# 最後裁出花頭（花束、花盆用）和整朵花（小卡片用）。
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

src = Image.open(sys.argv[1]).convert('RGB')
dst = sys.argv[2]
A = np.asarray(src).astype(np.float32)
# 實心的門檻：慈悲串經的花有一圈淡黃的光，門檻高一點，光才會是半透明的
SOLID = {'chaplet': 75}
GLOW = {'chaplet': 1.1}

# 四張卡片裡畫花的範圍（原圖座標，不含底下的字）
CARDS = {
    'rosary':  (100, 362, 395, 735),
    'chaplet': (435, 362, 730, 735),
    'bible':   (770, 362, 1065, 735),
    'novena':  (1105, 362, 1400, 735),
}

def cut(name, box):
    x0, y0, x1, y1 = box
    P = A[y0:y1, x0:x1]
    h, w, _ = P.shape
    # 卡片的底色：邊框一圈的中位數
    ring = np.concatenate([P[:6].reshape(-1, 3), P[-6:].reshape(-1, 3), P[:, :6].reshape(-1, 3), P[:, -6:].reshape(-1, 3)])
    bg = np.median(ring, axis=0)
    # 每個像素離底色多遠（GIMP 的「顏色轉透明」：每個色版分別看能透明到什麼程度）
    lo = np.where(P > bg, (P - bg) / np.maximum(255 - bg, 1), (bg - P) / np.maximum(bg, 1))
    a_soft = np.clip(lo.max(axis=2), 0, 1)
    dist = np.sqrt(((P - bg) ** 2).sum(axis=2))
    # 實心的部分：明顯不是底色的地方，補起被輪廓包住的白（白色花瓣不能變透明）
    solid = dist > SOLID.get(name, 38)
    solid = ndi.binary_closing(solid, iterations=2)
    # 被輪廓包住的洞：顏色明顯不是底色（白色的花瓣）才補；和底色一樣的（念珠圈住的空隙）留著透明
    filled = ndi.binary_fill_holes(solid)
    holes, nh = ndi.label(filled & ~solid)
    for i in range(1, nh + 1):
        m = holes == i
        if m.sum() < 150 or dist[m].mean() > 14:
            solid |= m
    solid = ndi.binary_opening(solid, iterations=1)
    # 只留最大的幾塊（花、莖、念珠），零星的雜點丟掉
    lab, n = ndi.label(solid)
    if n:
        sizes = ndi.sum(solid, lab, range(1, n + 1))
        keep = [i + 1 for i, s in enumerate(sizes) if s > 120]
        solid = np.isin(lab, keep)
    # 實心處不透明；外面用柔和的透明度（光暈、邊緣），只在實心附近、而且明顯高於雜訊才算
    near = ndi.binary_dilation(solid, iterations=10)
    soft = np.where(near & (dist > 9), a_soft, 0)
    glow = None
    if name in GLOW:
        # 光暈：原圖的光暈去背後會變成一顆顆的雜點，深色底上很髒。改畫成一圈柔和的金光：
        # 透明度照原來的光暈抹平，顏色一律是淡金色，深色、淺色的底上都像在發光
        glow = np.clip(ndi.gaussian_filter(soft.astype(np.float32), 2.6) * GLOW[name], 0, 0.6)
        glow = np.where(glow < 0.04, 0, glow)
        soft = glow
    alpha = np.where(solid, 1.0, np.clip((soft - 0.04) / 0.96, 0, 1)) if glow is None else np.where(solid, 1.0, glow)
    # 邊緣羽化一點點
    alpha = np.maximum(alpha, ndi.gaussian_filter(solid.astype(np.float32), 0.7) * (alpha > 0))
    alpha = np.clip(alpha, 0, 1)
    # 半透明的地方把混進去的底色扣掉，深色底上才不會有一圈白邊
    a3 = np.maximum(alpha[..., None], 1e-3)
    C = np.where(alpha[..., None] < 0.999, (P - (1 - a3) * bg) / a3, P)
    C = np.clip(C, 0, 255)
    if glow is not None:
        C = np.where(solid[..., None], C, np.array([255, 232, 160], np.float32))
    rgba = np.dstack([C, alpha * 255]).astype(np.uint8)
    im = Image.fromarray(rgba, 'RGBA')
    bb = im.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox()
    im = im.crop((max(0, bb[0] - 3), max(0, bb[1] - 3), min(w, bb[2] + 3), min(h, bb[3] + 3)))
    return im


# ── 花頭：從整朵花的上半截裁出來，補成正方形 ──
CUT = {'rosary': 152, 'chaplet': 207, 'bible': 222, 'novena': 222}
ROUND = {'bible': 1.0, 'novena': 1.0}     # 向日葵和紫花的下緣有葉子，改用圓形裁

def head_of(k, im):
    cut = CUT[k]
    A = np.asarray(im).astype(np.float32)[:cut].copy()
    a = A[..., 3]
    if k in ROUND:
        ys, xs = np.nonzero(a[: int(cut * 0.85)] > 128)
        cy, cx = ys.mean(), xs.mean()
        r = (cy - ys.min()) * ROUND[k] + 4
        yy, xx = np.mgrid[0:A.shape[0], 0:A.shape[1]]
        d = np.sqrt((yy - cy) ** 2 + (xx - cx) ** 2)
        A[..., 3] = a * np.clip((r - d) / 3 + 0.5, 0, 1)
    head = Image.fromarray(A.astype(np.uint8), 'RGBA')
    head = head.crop(head.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox())
    s = max(head.size)
    sq = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    sq.paste(head, ((s - head.width) // 2, (s - head.height) // 2))
    return sq

# ── 輸出：花頭 192×192，整朵花高 300 ──
def save(im, path, size):
    im = im.convert('RGBa').resize(size, Image.LANCZOS).convert('RGBA')   # 先乘上透明度再縮，邊緣才不會發黑
    im.save(path, 'WEBP', quality=88, method=6)
    print(path, size)

for k, box in CARDS.items():
    whole = cut(k, box)
    save(head_of(k, whole), f'{dst}/{k}.webp', (192, 192))
    save(whole, f'{dst}/{k}-whole.webp', (round(whole.width * 300 / whole.height), 300))
