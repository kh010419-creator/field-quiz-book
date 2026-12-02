"""현장지식 퀴즈북 — 3차 도해 생성기 (2차 대량 확충 문항용 8종).

외부 이미지 없이 레포 안 정적 PNG로 넣기 위한 스크립트.
사용: python3 make_quiz_assets3.py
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


def step_box(d, x, y, w, h, num, head, body, color=BRAND, tint=BRAND_T):
    rrect(d, (x, y, x + w, y + h), 14, tint)
    d.ellipse((x + 14, y + 14, x + 42, y + 42), fill=color)
    text(d, (x + 28, y + 28), str(num), 15, "#ffffff", anchor="mm")
    text(d, (x + 52, y + 20), head, 17, INK)
    for i, line in enumerate(body):
        text(d, (x + 52, y + 46 + i * 20), line, 13, MUTED)


# ---------------------------------------------------------------- 1. PNP/NPN
def img_pnp_npn():
    im, d = canvas()
    title(d, "PNP와 NPN 센서 결선", "PLC 입력 공통(COM)을 어디에 물리는가")
    for i, (name, com, tint, color, arrow_dir) in enumerate([
            ("PNP (소스)", "COM → 0V", OK_T, OK, 1),
            ("NPN (싱크)", "COM → 24V", WARN_T, WARN, -1)]):
        x = 40 + i * 360
        rrect(d, (x, 96, x + 320, 348), 16, tint)
        text(d, (x + 20, 110), name, 19, color)
        rrect(d, (x + 20, 150, x + 130, 240), 10, "#ffffff", LINE)
        text(d, (x + 75, 180), "센서", 17, INK, anchor="mm")
        text(d, (x + 75, 206), "24V/0V", 13, MUTED, anchor="mm")
        rrect(d, (x + 200, 150, x + 300, 240), 10, "#ffffff", LINE)
        text(d, (x + 250, 180), "PLC", 17, INK, anchor="mm")
        text(d, (x + 250, 206), "입력", 13, MUTED, anchor="mm")
        y = 195
        arrow(d, x + 132, y - 8, x + 198, y - 8, color, 3)
        text(d, (x + 165, y - 26), "신호", 12, color, anchor="mm")
        text(d, (x + 20, 256), "공통 " + com, 15, color)
        text(d, (x + 20, 280), "센서 형과 공통이 반대면", 12, MUTED)
        text(d, (x + 20, 300), "신호가 안 들어오거나 상시 켜짐", 12, MUTED)
    note(d, "센서 형과 입력 COM을 먼저 맞추고, 금속을 대 입력 LED를 확인한다.")
    im.save(os.path.join(OUT, "robot-pnp-npn.png"))


# ---------------------------------------------------------------- 2. PLC 스캔
def img_scan_cycle():
    im, d = canvas()
    title(d, "PLC 스캔 사이클", "입력 갱신 → 프로그램 연산 → 출력 갱신을 반복한다")
    boxes = [("입력 갱신", "센서·버튼 상태를\n한 번에 읽는다", BRAND_T, BRAND),
             ("프로그램 연산", "래더를 위에서\n아래로 실행", OK_T, OK),
             ("출력 갱신", "결과를 출력부에\n한꺼번에 반영", WARN_T, WARN)]
    for i, (head, body, tint, color) in enumerate(boxes):
        x = 55 + i * 230
        rrect(d, (x, 130, x + 190, 268), 16, tint)
        text(d, (x + 95, 152), head, 18, INK, anchor="mm")
        for j, line in enumerate(body.split("\n")):
            text(d, (x + 95, 186 + j * 24), line, 13, MUTED, anchor="mm")
        if i < 2:
            arrow(d, x + 194, 199, x + 222, 199, INK2, 3)
    arrow(d, 665, 272, 665, 330, BRAND, 3)
    arrow(d, 665, 330, 145, 330, BRAND, 3)
    arrow(d, 145, 330, 145, 276, BRAND, 3)
    text(d, (405, 336), "스캔 타임 = 한 바퀴 도는 시간 (보통 수~수십 ms)", 13, BRAND, anchor="mm")
    note(d, "스캔이 길면 짧은 입력을 놓친다. 래치나 인터럽트로 잡고 지연을 계측한다.")
    im.save(os.path.join(OUT, "plc-scan-cycle.png"))


# ---------------------------------------------------------------- 3. 상회전
def img_phase_rotation():
    im, d = canvas()
    title(d, "3상 전동기 상회전", "두 상을 바꾸면 회전 방향이 뒤집힌다")
    for i, (label, swap, color, arrow_color) in enumerate([
            ("정회전 (R-S-T)", "R-S-T 그대로", OK_T, OK),
            ("역회전 (S-R-T)", "R과 S를 맞바꿈", DANGER_T, DANGER)]):
        x = 45 + i * 350
        rrect(d, (x, 100, x + 315, 330), 16, color)
        text(d, (x + 157, 120), label, 18, INK, anchor="mm")
        d.ellipse((x + 105, 155, x + 225, 275), outline=INK2, width=3)
        text(d, (x + 165, 215), "M", 30, INK, anchor="mm")
        text(d, (x + 157, 292), swap, 14, MUTED, anchor="mm")
        # 회전 화살표 (정회전은 위쪽 시계, 역회전은 아래쪽 반시계)
        if i == 0:
            d.arc((x + 60, 150, x + 270, 250), 200, 340, fill=arrow_color, width=4)
            arrow(d, x + 250, 172, x + 268, 187, arrow_color, 4)
        else:
            d.arc((x + 60, 180, x + 270, 280), 20, 160, fill=arrow_color, width=4)
            arrow(d, x + 78, 258, x + 60, 240, arrow_color, 4)
        for j, phase in enumerate(["R", "S", "T"]):
            yy = 170 + j * 45
            text(d, (x + 32, yy), phase, 15, INK2, anchor="rm")
            d.line((x + 38, yy, x + 100, 215), fill=LINE, width=2)
    note(d, "방향 변경 전 커플링을 분리해 무부하로 확인한다. 펌프는 역회전에 약하다.")
    im.save(os.path.join(OUT, "electric-phase-rotation.png"))


# ---------------------------------------------------------------- 4. 미터인/아웃
def img_meter_out():
    im, d = canvas()
    title(d, "실린더 속도제어: 미터아웃", "배기 쪽을 조여 움직임을 안정시킨다")
    rrect(d, (60, 110, 700, 300), 16, GREY)
    # 실린더
    rrect(d, (120, 160, 400, 250), 10, "#ffffff", INK2)
    d.rectangle((130, 168, 210, 242), fill=BRAND_T, outline=BRAND)
    d.line((400, 205, 520, 205), fill=INK2, width=8)
    text(d, (270, 205), "실린더", 15, MUTED, anchor="mm")
    # 밸브
    rrect(d, (520, 145, 660, 265), 12, "#ffffff", INK2)
    text(d, (590, 175), "속도제어", 14, INK, anchor="mm")
    text(d, (590, 197), "밸브", 14, INK, anchor="mm")
    text(d, (590, 226), "배기 측 조임", 12, WARN, anchor="mm")
    arrow(d, 405, 180, 515, 180, BRAND, 3)
    arrow(d, 515, 232, 405, 232, WARN, 3)
    text(d, (460, 160), "공급", 12, BRAND, anchor="mm")
    text(d, (460, 250), "배기", 12, WARN, anchor="mm")
    text(d, (60, 316), "공급 쪽을 조이면(미터인) 부하에 따라 속도가 흔들리기 쉽다. 배기 조임(미터아웃)이 일반적이다.", 13, MUTED)
    note(d, "실린더를 천천히 내보내며 끝 충돌과 속도 흔들림을 확인하고, 부하를 걸어 속도가 유지되는지 본다.")
    im.save(os.path.join(OUT, "pneumatic-meter-out.png"))


# ---------------------------------------------------------------- 5. 과열도/과냉도
def img_superheat():
    im, d = canvas()
    title(d, "과열도와 과냉도", "포화온도보다 얼마나 더 뜨겁거나 차가운가")
    # 증발기
    rrect(d, (55, 110, 350, 330), 16, BRAND_T)
    text(d, (202, 128), "증발기", 18, BRAND, anchor="mm")
    text(d, (202, 160), "포화온도 5℃", 14, INK, anchor="mm")
    text(d, (202, 186), "출구 온도 12℃", 14, INK, anchor="mm")
    rrect(d, (95, 210, 310, 262), 10, "#ffffff", LINE)
    text(d, (202, 236), "과열도 = 12 - 5 = 7K", 15, OK, anchor="mm")
    text(d, (202, 288), "증발기 출구가 포화보다 더 뜨거움", 12, MUTED, anchor="mm")
    # 응축기
    rrect(d, (410, 110, 705, 330), 16, WARN_T)
    text(d, (557, 128), "응축기", 18, WARN, anchor="mm")
    text(d, (557, 160), "포화온도 45℃", 14, INK, anchor="mm")
    text(d, (557, 186), "출구 온도 40℃", 14, INK, anchor="mm")
    rrect(d, (450, 210, 665, 262), 10, "#ffffff", LINE)
    text(d, (557, 236), "과냉도 = 45 - 40 = 5K", 15, WARN, anchor="mm")
    text(d, (557, 288), "응축기 출구가 포화보다 더 차가움", 12, MUTED, anchor="mm")
    note(d, "압력-온도표로 포화온도를 구해 계산하고, 과열도·과냉도를 함께 본다.")
    im.save(os.path.join(OUT, "hvac-superheat-subcool.png"))


# ---------------------------------------------------------------- 6. Gage R&R
def img_gage_rr():
    im, d = canvas()
    title(d, "Gage R&R: 반복성과 재현성", "측정 변동을 사람과 장비로 나눠 본다")
    rrect(d, (40, 100, 350, 330), 16, BRAND_T)
    text(d, (56, 116), "반복성 (Repeatability)", 16, BRAND)
    text(d, (56, 146), "같은 사람이 같은 부품을", 13, MUTED)
    text(d, (56, 168), "여러 번 잴 때의 변동", 13, MUTED)
    for i, v in enumerate([150, 153, 149, 152, 150]):
        y = 248 + (v - 150) * 2
        d.ellipse((90 + i * 45, y, 106 + i * 45, y + 16), fill=BRAND)
    rrect(d, (400, 100, 720, 330), 16, OK_T)
    text(d, (416, 116), "재현성 (Reproducibility)", 16, OK)
    text(d, (416, 146), "사람이나 조건이 바뀔 때", 13, MUTED)
    text(d, (416, 168), "평균이 달라지는 변동", 13, MUTED)
    for i, (x, v) in enumerate([(440, 150), (490, 157), (545, 146), (600, 158), (655, 151)]):
        y = 248 + (v - 150) * 2
        d.ellipse((x, y, x + 16, y + 16), fill=OK)
    note(d, "측정 변동이 공차에 비해 크면 판정을 믿기 어렵다. 게이지와 교육으로 줄인다.")
    im.save(os.path.join(OUT, "quality-gage-rr.png"))


# ---------------------------------------------------------------- 7. LOTO
def img_loto():
    im, d = canvas()
    title(d, "LOTO 6단계", "전원을 끊고 잠근 뒤 잔류 에너지까지 확인한다")
    steps = [
        ("준비", ["작업 범위와", "에너지원 확인"]),
        ("차단", ["전원·공압·유압", "공급 끊기"]),
        ("잠금", ["개인 자물쇠로", "조작 금지"]),
        ("표찰", ["누가 왜 잠갔는지", "표시"]),
        ("확인", ["잔압 빼고", "재가동 없는지"]),
        ("해제", ["작업자 확인 후", "자물쇠 제거"]),
    ]
    for i, (head, body) in enumerate(steps):
        col = i % 3
        row = i // 3
        x = 40 + col * 240
        y = 96 + row * 146
        step_box(d, x, y, 220, 124, i + 1, head, body,
                 BRAND if row == 0 else OK, BRAND_T if row == 0 else OK_T)
    note(d, "작업자마다 자기 자물쇠를 채우고, 확인 없이 전원을 넣지 않는다.")
    im.save(os.path.join(OUT, "factory-loto.png"))


# ---------------------------------------------------------------- 8. 소화기 종류
def img_extinguisher():
    im, d = canvas()
    title(d, "화재 종류와 소화기", "불의 종류에 맞는 약제를 고른다")
    rows = [("A급", "종이·목재·섬유", "물·분말·포말", OK_T, OK),
            ("B급", "기름·유류", "포말·분말·이산화탄소", WARN_T, WARN),
            ("C급", "전기 설비", "이산화탄소·분말 (물 금지)", DANGER_T, DANGER)]
    for i, (cls, what, ext, tint, color) in enumerate(rows):
        y = 100 + i * 92
        rrect(d, (40, y, 720, y + 76), 14, tint)
        d.ellipse((58, y + 16, 102, y + 60), fill=color)
        text(d, (80, y + 38), cls, 15, "#ffffff", anchor="mm")
        text(d, (120, y + 20), what, 16, INK)
        text(d, (120, y + 46), "적합: " + ext, 14, color)
    note(d, "물은 전기 화재에 감전, 유류 화재에는 기름을 튀긴다. 약제를 맞춰 쓴다.")
    im.save(os.path.join(OUT, "fire-extinguisher-class.png"))


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for fn in (img_pnp_npn, img_scan_cycle, img_phase_rotation, img_meter_out,
               img_superheat, img_gage_rr, img_loto, img_extinguisher):
        fn()
        print("saved", fn.__name__)
