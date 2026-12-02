"""현장지식 퀴즈북 — 4차 도해 생성기 (3차 대량 확충 문항용 8종).

외부 이미지 없이 레포 안 정적 PNG로 넣기 위한 스크립트.
사용: python3 make_quiz_assets4.py
결과: assets/*.png (760×460)
"""
import math
import os

from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets")
FONT = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf"

W, H = 760, 460
BG = "#ffffff"
INK = "#15181d"
INK2 = "#3d434d"
MUTED = "#737a86"
LINE = "#e7e9ee"
BRAND = "#2b59ff"
BRAND_T = "#eef2ff"
OK = "#0e9f6e"
OK_T = "#e8f7f1"
WARN = "#c9741f"
WARN_T = "#fdf2e4"
DANGER = "#d43b3b"
DANGER_T = "#fdecec"
GREY = "#eef0f4"


def font(size):
    return ImageFont.truetype(FONT, size)


def canvas(h=H):
    im = Image.new("RGB", (W, h), BG)
    return im, ImageDraw.Draw(im)


def text(d, xy, s, size=20, color=INK, anchor="la"):
    d.text(xy, s, font=font(size), fill=color, anchor=anchor)


def title(d, s, sub=""):
    text(d, (40, 30), s, 25, INK)
    if sub:
        text(d, (40, 66), sub, 16, MUTED)


def rrect(d, box, r, fill, outline=None, width=2):
    d.rounded_rectangle(box, radius=r, fill=fill, outline=outline, width=width)


def arrow(d, x1, y1, x2, y2, color=BRAND, width=4, head=11):
    d.line((x1, y1, x2, y2), fill=color, width=width)
    ang = math.atan2(y2 - y1, x2 - x1)
    for s in (0.5, -0.5):
        d.line((x2, y2, x2 - head * math.cos(ang - s), y2 - head * math.sin(ang - s)),
               fill=color, width=width)


def note(d, s, color=BRAND, box=BRAND_T, y=392, size=15):
    rrect(d, (40, y, 720, y + 44), 12, box)
    text(d, (56, y + 22), s, size, color, anchor="lm")


# ---------------------------------------------------------------- 1. 로봇 안전구역
def img_robot_safety():
    im, d = canvas()
    title(d, "안전 스캐너의 2단 구역", "경고구역은 감속, 보호구역은 정지")
    d.ellipse((250, 96, 706, 344), fill=WARN_T, outline=WARN, width=3)
    d.ellipse((372, 152, 584, 288), fill=DANGER_T, outline=DANGER, width=3)
    # 로봇
    rrect(d, (450, 250, 510, 300), 8, "#ffffff", INK2, 2)
    d.line((480, 250, 480, 196), fill=INK2, width=9)
    d.line((480, 196, 528, 176), fill=INK2, width=9)
    d.ellipse((522, 168, 542, 188), fill=BRAND)
    text(d, (480, 276), "로봇", 13, MUTED, anchor="mm")
    text(d, (478, 120), "경고구역 · 감속", 15, WARN, anchor="mm")
    text(d, (398, 174), "보호구역 · 정지", 15, DANGER, anchor="mm")
    # 범례·사람
    rrect(d, (40, 110, 232, 330), 14, GREY)
    text(d, (56, 124), "구역 크기", 16, INK)
    text(d, (56, 154), "= 로봇 정지거리", 13, INK2)
    text(d, (56, 176), "  + 스캐너 응답시간", 13, INK2)
    text(d, (56, 198), "  + 여유", 13, INK2)
    text(d, (56, 228), "측정은 최악 조건", 13, MUTED)
    text(d, (56, 250), "(최고 속도·최대 페이로드)", 13, MUTED)
    d.ellipse((104, 280, 118, 294), fill=INK2)
    d.line((111, 296, 111, 314), fill=INK2, width=4)
    d.line((99, 306, 123, 306), fill=INK2, width=3)
    arrow(d, 132, 296, 220, 296, DANGER, 3)
    text(d, (176, 282), "사람 접근", 12, DANGER, anchor="mm")
    note(d, "경계에서 실제로 감속·정지하는지 시험하고, 문 열림 인터록과 함께 확인한다.")
    im.save(os.path.join(OUT, "robot-safety-zone.png"))


# ---------------------------------------------------------------- 2. Y-Δ 기동
def img_star_delta():
    im, d = canvas()
    title(d, "Y-Δ 기동", "Y로 기동해 전류를 줄이고, 회전이 오른 뒤 Δ로 넘긴다")
    for i, (name, color, tint) in enumerate([("Y 결선 (기동)", OK, OK_T), ("Δ 결선 (운전)", BRAND, BRAND_T)]):
        x = 40 + i * 350
        rrect(d, (x, 96, x + 320, 318), 16, tint)
        text(d, (x + 160, 116), name, 17, color, anchor="mm")
    # Y: 세 권선이 한 점으로
    cx, cy = 200, 236
    for j, ang in enumerate((90, 210, 330)):
        a = math.radians(ang)
        ex, ey = cx + 62 * math.cos(a), cy - 62 * math.sin(a)
        d.line((cx, cy, ex, ey), fill=INK2, width=7)
        text(d, (cx + 96 * math.cos(a), cy - 96 * math.sin(a)), "U V W"[j] if False else ["U", "V", "W"][j],
             15, INK2, anchor="mm")
    d.ellipse((cx - 7, cy - 7, cx + 7, cy + 7), fill=OK)
    text(d, (cx, cy + 18), "중성점", 12, OK, anchor="mm")
    text(d, (200, 300), "권선 전압 = 선간 / √3 → 전류 감소", 12, MUTED, anchor="mm")
    # Δ: 삼각형
    pts = [(510, 300), (560, 196), (660, 300)]
    for j in range(3):
        d.line((pts[j][0], pts[j][1], pts[(j + 1) % 3][0], pts[(j + 1) % 3][1]), fill=INK2, width=7)
    for j, lbl in enumerate(["U", "V", "W"]):
        off = [(-18, 6), (0, -16), (18, 6)][j]
        text(d, (pts[j][0] + off[0], pts[j][1] + off[1]), lbl, 15, INK2, anchor="mm")
    text(d, (585, 330), "권선에 선간 전압이 그대로", 12, MUTED, anchor="mm")
    # 전류 곡선
    rrect(d, (40, 340, 720, 386), 10, GREY)
    text(d, (56, 350), "기동전류", 12, MUTED)
    d.line((120, 376, 700, 376), fill=LINE, width=2)
    d.line((120, 348, 120, 376), fill=LINE, width=2)
    d.line((120, 352, 300, 352), fill=WARN, width=3)
    d.line((300, 354, 320, 366), fill=WARN, width=3)
    d.line((320, 366, 700, 366), fill=OK, width=3)
    text(d, (300, 344), "Δ 전환", 12, WARN, anchor="mm")
    text(d, (660, 356), "정상 운전", 12, OK, anchor="mm")
    note(d, "너무 빨리 넘기면 큰 전류가 다시 흐르고, 늦으면 토크가 모자라 진동한다.")
    im.save(os.path.join(OUT, "electric-star-delta.png"))


# ---------------------------------------------------------------- 3. OEE
def img_oee():
    im, d = canvas()
    title(d, "OEE = 가동률 × 성능 × 품질", "어느 요소가 손실인지 나눠 본다")
    items = [("가동률", "실제 가동시간 / 계획시간", "90%", BRAND, BRAND_T),
             ("성능", "이론 사이클 대비 실제 속도", "95%", OK, OK_T),
             ("품질", "양품 수 / 생산 수", "98%", WARN, WARN_T)]
    for i, (head, body, val, color, tint) in enumerate(items):
        x = 40 + i * 240
        rrect(d, (x, 100, x + 200, 206), 14, tint)
        text(d, (x + 16, 112), head, 17, INK)
        text(d, (x + 16, 142), body, 12, MUTED)
        text(d, (x + 184, 176), val, 26, color, anchor="rm")
        if i < 2:
            text(d, (x + 220, 150), "×", 24, INK2, anchor="mm")
    arrow(d, 140, 210, 140, 246, INK2, 3)
    arrow(d, 380, 210, 380, 246, INK2, 3)
    arrow(d, 620, 210, 620, 246, INK2, 3)
    rrect(d, (200, 250, 560, 340), 16, GREY)
    text(d, (380, 272), "0.90 × 0.95 × 0.98 = 0.838", 20, INK, anchor="mm")
    text(d, (380, 306), "OEE 83.8% · 손실 16.2%", 17, DANGER, anchor="mm")
    text(d, (40, 356), "막힘(가동) · 느린 속도(성능) · 불량(품질) 중 어디서 잃었는지 먼저 가른다.", 13, MUTED)
    note(d, "같은 83.8%라도 손실 원인이 다르면 대책이 전혀 다르다. 세 요소를 따로 기록한다.")
    im.save(os.path.join(OUT, "factory-oee-tree.png"))


# ---------------------------------------------------------------- 4. 관리도 규칙
def img_spc():
    im, d = canvas()
    title(d, "관리도 이상 신호", "관리한계 안이라도 한쪽으로 몰리면 이상이다")
    x0, y0, x1, y1 = 90, 110, 690, 330
    d.line((x0, y1, x1, y1), fill=INK2, width=2)
    d.line((x0, y0, x0, y1), fill=INK2, width=2)
    cl, ucl, lcl = (y0 + y1) / 2, y0 + 26, y1 - 26
    for y, lbl, color in [(ucl, "UCL", WARN), (cl, "CL", MUTED), (lcl, "LCL", WARN)]:
        d.line((x0, y, x1, y), fill=color, width=2 if lbl != "CL" else 1)
        text(d, (x0 - 8, y), lbl, 12, color, anchor="rm")
    vals = [-0.10, -0.18, -0.05, -0.13, 0.02, 0.08, 0.12, 0.16, 0.20, 0.24, 0.18, 0.22, 0.14, 0.09]
    pts = []
    for i, v in enumerate(vals):
        x = x0 + 24 + i * 41
        y = cl - v * (y1 - y0) * 1.4
        pts.append((x, y))
    for i in range(len(pts) - 1):
        d.line((pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]), fill=BRAND, width=2)
    for i, (x, y) in enumerate(pts):
        color = OK if 5 <= i <= 11 else BRAND
        d.ellipse((x - 5, y - 5, x + 5, y + 5), fill=color)
    d.rectangle((pts[5][0] - 10, ucl, pts[11][0] + 10, cl), outline=OK, width=2)
    text(d, ((pts[5][0] + pts[11][0]) / 2, cl + 22), "연속 7점이 중심선 위", 12, OK, anchor="mm")
    text(d, (x1, y1 + 12), "측정 순서 →", 12, MUTED, anchor="ra")
    note(d, "한 점이 한계를 벗어남, 연속 7점 한쪽 몰림, 연속 상승·하강은 모두 조사 대상이다.")
    im.save(os.path.join(OUT, "quality-spc-rules.png"))


# ---------------------------------------------------------------- 5. 실린더 추력
def img_cylinder_force():
    im, d = canvas()
    title(d, "실린더 추력 = 압력 × 유효 면적", "후진은 로드 단면적만큼 힘이 작다")
    # 실린더 본체
    rrect(d, (110, 140, 520, 268), 12, "#ffffff", INK2, 3)
    d.rectangle((110, 148, 150, 260), fill=GREY)
    d.rectangle((300, 148, 330, 260), fill=BRAND_T, outline=BRAND, width=2)
    d.line((330, 204, 640, 204), fill=INK2, width=14)
    text(d, (132, 204), "P", 20, INK2, anchor="mm")
    text(d, (150, 120), "전진 (로드 반대)", 13, BRAND)
    text(d, (452, 120), "후진 (로드 쪽)", 13, OK)
    arrow(d, 60, 204, 104, 204, BRAND, 3)
    text(d, (58, 232), "공기", 12, BRAND)
    # 면적 표시
    d.line((380, 150, 380, 258), fill=BRAND, width=3)
    text(d, (392, 150), "A1 = πD²/4", 13, BRAND)
    d.line((560, 186, 560, 222), fill=OK, width=3)
    text(d, (574, 176), "A2 = π(D²-d²)/4", 13, OK)
    rrect(d, (40, 288, 350, 378), 12, BRAND_T)
    text(d, (56, 300), "전진 힘", 14, BRAND)
    text(d, (56, 324), "0.5MPa · D50 → 약 982N", 13, INK)
    text(d, (56, 348), "면적이 커 힘이 세다", 12, MUTED)
    rrect(d, (390, 288, 720, 378), 12, OK_T)
    text(d, (406, 300), "후진 힘", 14, OK)
    text(d, (406, 324), "0.5MPa · D50 · d20 → 약 825N", 13, INK)
    text(d, (406, 348), "로드가 자리를 차지해 작다", 12, MUTED)
    note(d, "큰 힘이 필요한 방향은 로드 반대쪽에 압력을 넣고, 계산값보다 여유를 둔다.")
    im.save(os.path.join(OUT, "pneumatic-cylinder-force.png"))


# ---------------------------------------------------------------- 6. RTD 결선
def img_rtd_wiring():
    im, d = canvas()
    title(d, "RTD 2·3·4선식", "선이 많을수록 리드선 저항의 영향을 덜 받는다")
    rows = [("2선식", "리드선 저항이 그대로 더해져 오차가 커진다", 2, WARN),
            ("3선식", "한 선의 저항을 상쇄해 실무에서 가장 흔하다", 3, OK),
            ("4선식", "전류선과 전압선을 나눠 정밀 측정에 쓴다", 4, BRAND)]
    for i, (name, desc, wires, color) in enumerate(rows):
        y = 92 + i * 96
        rrect(d, (40, y, 720, y + 84), 12, GREY)
        text(d, (56, y + 12), name, 16, color)
        text(d, (56, y + 44), desc, 12, MUTED)
        # RTD 소자
        rrect(d, (400, y + 20, 470, y + 64), 8, "#ffffff", INK2, 2)
        text(d, (435, y + 42), "RTD", 13, INK2, anchor="mm")
        # 트랜스미터
        rrect(d, (600, y + 20, 700, y + 64), 8, "#ffffff", INK2, 2)
        text(d, (650, y + 42), "계기", 13, INK2, anchor="mm")
        for w in range(wires):
            yy = y + 32 + w * 9
            d.line((470, yy, 600, yy), fill=color, width=2)
        text(d, (535, y + 12), "%d가닥" % wires, 11, color, anchor="mm")
    note(d, "2선식은 배선이 길면 오차가 커진다. 정밀 측정은 3선식 이상으로 결선한다.")
    im.save(os.path.join(OUT, "sensor-rtd-wiring.png"))


# ---------------------------------------------------------------- 7. VLAN 트렁크
def img_vlan_trunk():
    im, d = canvas()
    title(d, "VLAN과 트렁크", "스위치를 나누고, 태그를 붙여 한 선로로 넘긴다")
    for i, x in enumerate((60, 460)):
        rrect(d, (x, 110, x + 240, 330), 14, BRAND_T)
        text(d, (x + 120, 130), "스위치 %d" % (i + 1), 16, INK, anchor="mm")
    # 트렁크
    d.line((300, 186, 460, 186), fill=INK2, width=8)
    d.line((300, 262, 460, 262), fill=INK2, width=8)
    rrect(d, (312, 150, 448, 200), 8, "#ffffff", INK2, 2)
    text(d, (380, 166), "트렁크", 13, INK, anchor="mm")
    text(d, (380, 186), "태그 10 · 20", 11, BRAND, anchor="mm")
    # 각 스위치의 액세스 포트
    for i, x in enumerate((84, 484)):
        for j, (vlan, color) in enumerate([("VLAN10", BRAND), ("VLAN20", OK)]):
            y = 202 + j * 58
            rrect(d, (x, y, x + 150, y + 46), 8, "#ffffff", color, 2)
            text(d, (x + 12, y + 6), vlan, 12, color)
            text(d, (x + 12, y + 24), "PC · 태그 없음", 11, MUTED)

    text(d, (380, 318), "같은 VLAN끼리만 통신 · 다른 VLAN은 라우터/게이트웨이 필요", 12, MUTED, anchor="mm")
    note(d, "양쪽 트렁크의 허용 VLAN과 네이티브 VLAN이 다르면 통신이 끊긴다.")
    im.save(os.path.join(OUT, "it-vlan-trunk.png"))


# ---------------------------------------------------------------- 8. 습공기 선도
def img_psychrometric():
    im, d = canvas()
    title(d, "습공기 선도 읽기", "냉각해 노점 아래로 내려야 물이 빠진다")
    x0, y0, x1, y1 = 100, 108, 690, 300
    d.line((x0, y1, x1, y1), fill=INK2, width=2)
    d.line((x0, y0, x0, y1), fill=INK2, width=2)
    text(d, (x1, y1 + 16), "건구온도 →", 12, MUTED, anchor="ra")
    text(d, (x0 - 8, y0 + 8), "절대", 11, MUTED, anchor="ra")
    text(d, (x0 - 8, y0 + 26), "습도", 11, MUTED, anchor="ra")

    curve = []
    for i in range(0, 101):
        t = i / 100.0
        xx = x0 + 20 + t * (x1 - x0 - 40)
        yy = y1 - 12 - (t ** 1.7) * (y1 - y0 - 26)
        curve.append((xx, yy))
    d.line(curve, fill=BRAND, width=3)
    text(d, (556, 110), "포화 곡선 (100%)", 13, BRAND, anchor="lm")

    p = (x0 + 130, y1 - 104)
    d.ellipse((p[0] - 6, p[1] - 6, p[0] + 6, p[1] + 6), fill=DANGER)
    text(d, (p[0] - 12, p[1] - 10), "실내 공기", 13, DANGER, anchor="rm")
    d.line((p[0], p[1], p[0], y1), fill=LINE, width=2)
    text(d, (p[0], y1 + 16), "건구", 11, MUTED, anchor="ma")
    d.line((p[0], p[1], x0, p[1]), fill=LINE, width=2)

    nd = next((xx, yy) for (xx, yy) in curve if yy <= p[1])
    d.line((p[0], p[1], nd[0], p[1]), fill=OK, width=2)
    d.ellipse((nd[0] - 6, p[1] - 6, nd[0] + 6, p[1] + 6), fill=OK)
    text(d, (nd[0], p[1] - 20), "노점", 13, OK, anchor="ma")

    rrect(d, (100, 326, 690, 384), 12, GREY)
    text(d, (114, 336), "냉각 제습: 이슬점(노점) 아래로 온도를 내리면 물이 맺혀 빠진다.", 13, INK2)
    text(d, (114, 360), "재열: 습도는 그대로 두고 온도만 다시 올려 보낸다.", 13, INK2)
    note(d, "노점은 냉각을 멈춰야 하는 온도다. 결로와 제습 판단의 기준이 된다.")
    im.save(os.path.join(OUT, "hvac-psychrometric.png"))


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for fn in (img_robot_safety, img_star_delta, img_oee, img_spc,
               img_cylinder_force, img_rtd_wiring, img_vlan_trunk, img_psychrometric):
        fn()
        print("saved", fn.__name__)
