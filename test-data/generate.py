# -*- coding: utf-8 -*-
"""
生成「网球赛事住宿动态拼房看板」的全场景测试数据 (.xlsx)

★ 规模按本赛事标准签位设定：单打 64 签 / 双打 32 签 / 安慰赛 32 签 ★

一、单打（全部球员都参加单打，5 个项目都填到 64 签规模）
    U10橙球单打(不分性别)  44 人  →  64 签（20 轮空）
    U10绿球单打(不分性别)  64 人  →  64 签（ 0 轮空）
    U10标球单打(不分性别)  35 人  →  64 签（29 轮空）
    U12男子单打            63 人  →  64 签（ 1 轮空）
    U12女子单打            51 人  →  64 签（13 轮空）
    合计 257 人

二、双打（约 75% 球员兼报双打，按 32 签规模）
    U10橙球双打  32 人次 → 16 队
    U10绿球双打  47 人次 → 23 队 + 1 支单人队（数据缺失）
    U10标球双打  25 人次 → 11 队 + 1 支 3 人队（数据错误）
    U12男子双打  48 人次 → 24 队
    U12女子双打  40 人次 → 20 队
    合计 192 人次 / 96 队

三、安慰赛（5 张表全部为空）
    资格改由「单打第一轮失利」自动判定，表中不应有名单

四、故意埋入的现实数据问题（用于验证看板的容错与提示）
    1. 5 张空表（安慰赛）
    2. 性别列为空 2 人（朱一诺 / 陈思远）→ 导入后弹窗补全
    3. 重名 3 组：张伟 ×2（不同组别）、王梓萱 ×2（**同组别**，需身份证后四位区分）、刘洋 ×2（不同组别）
    4. 异常双打队伍 2 支：绿球最后一队仅 1 人、标球 01 队有 3 人
    5. 住宿组人数为奇数 3 个（U10-女47 / U12-男63 / U12-女51）→ 3 间落单

运行：python test-data/generate.py
"""
import random
from pathlib import Path
import openpyxl
from openpyxl.styles import Font, Alignment, PatternFill, Border, Side
from openpyxl.utils import get_column_letter

SEED = 20260911
rnd = random.Random(SEED)

# ---------------- 身份证号（含校验位，仅测试用，非真实号码） ----------------
_W = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
_CHK = '10X98765432'


def _check17(s17):
    return _CHK[sum(int(c) * w for c, w in zip(s17, _W)) % 11]


def cnid(area, birth, seq3):
    s = area + birth + seq3
    return s + _check17(s)


AREAS = ['110105', '310104', '440305', '330106', '510107', '420106', '320106',
         '210102', '370102', '610103', '350203', '430103', '500106', '340104',
         '130102', '220102', '230103', '360102', '450103', '520102']
CITIES = ['北京', '上海', '深圳', '杭州', '成都', '武汉', '南京', '沈阳', '济南', '西安',
          '厦门', '长沙', '重庆', '合肥', '石家庄', '长春', '哈尔滨', '南昌', '南宁', '贵阳']
TEL = ['35', '38', '39', '50', '58', '87', '89', '36', '37', '59']

SURNAMES = list('王李张刘陈杨黄赵吴周徐孙马朱胡郭何林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董潘袁蔡蒋余于杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石')
GIVEN_M = ['子轩', '浩然', '俊杰', '思远', '天佑', '铭泽', '泽宇', '浩宇', '宇航', '瑞霖',
           '博文', '明轩', '志强', '子睿', '宇轩', '嘉懿', '鸿涛', '一诺', '沐宸', '子涵',
           '家豪', '昱辰', '哲宇', '文博', '锦程', '世豪', '立诚', '俊熙', '予安', '亦然',
           '晨曦', '朗然', '岳恒', '承熙', '昱杰', '昊辰', '邦彦', '亦帆', '泽楷', '靖轩']
GIVEN_F = ['雨桐', '欣怡', '若曦', '梓萱', '芷晴', '诗涵', '语嫣', '静怡', '雪婷', '佳琪',
           '梦洁', '雅婷', '丽华', '思雨', '可欣', '欣妍', '念慈', '诗雨', '梦琪', '子萱',
           '亦菲', '舒涵', '若涵', '沐瑶', '思彤', '雨欣', '佳怡', '婉清', '婧怡', '雯萱',
           '艺涵', '洛熙', '心悦', '知微', '笑颜', '予诺', '语澄', '宁萱', '佳滢', '书瑶']

HEADERS = ["项目名称", "队伍名", "姓名", "证件号", "生日", "电话", "性别",
           "城市", "服装尺码", "推荐单位", "接收方式", "报名时间", "支付时间"]

# 预先占位：这些姓名作为「特定场景」专用，不由随机生成占用
PINNED = {'赵子轩', '钱昊然', '彭梦洁', '朱一诺', '陈思远', '张伟', '王梓萱', '刘洋'}
_used_names = set(PINNED)


def gen_name(gender):
    pool = GIVEN_M if gender == '男' else GIVEN_F
    for _ in range(5000):
        n = rnd.choice(SURNAMES) + rnd.choice(pool)
        if n not in _used_names:
            _used_names.add(n)
            return n
    raise RuntimeError('姓名池不足')


# ---------------- 单打项目定义：(项目名, 男, 女) ----------------
SINGLES = [
    ("U10橙球单打(不分性别)", 30, 14),   # 44
    ("U10绿球单打(不分性别)", 42, 22),   # 64
    ("U10标球单打(不分性别)", 24, 11),   # 35
    ("U12男子单打",           63,  0),   # 63
    ("U12女子单打",            0, 51),   # 51
]

_seq = 0


def new_person(proj, gender):
    global _seq
    _seq += 1
    age = 'U12' if 'U12' in proj else 'U10'
    male = (gender != '女')
    yr = (2015 if age == 'U10' else 2013) + (_seq % 2)
    mo = 1 + (_seq * 5) % 12
    dy = 1 + (_seq * 11) % 28
    birth = "%04d%02d%02d" % (yr, mo, dy)
    seq3 = "%02d" % (10 + _seq % 89) + ('1' if male else '2')
    return {
        'proj': proj, 'age': age, 'name': gen_name(gender), 'gender': gender,
        'birth': birth, 'id': cnid(AREAS[_seq % len(AREAS)], birth, seq3),
        'phone': '1' + TEL[_seq % len(TEL)] + "%08d" % ((_seq * 7919) % 100000000),
        'city': CITIES[_seq % len(CITIES)],
    }


by_proj = {}
for proj, nm, nf in SINGLES:
    lst = [new_person(proj, '男') for _ in range(nm)] + [new_person(proj, '女') for _ in range(nf)]
    rnd.shuffle(lst)
    by_proj[proj] = lst

P_ORANGE = "U10橙球单打(不分性别)"
P_GREEN = "U10绿球单打(不分性别)"
P_HARD = "U10标球单打(不分性别)"
P_B12 = "U12男子单打"
P_G12 = "U12女子单打"


def pick(proj, gender, k):
    hit = [p for p in by_proj[proj] if p['gender'] == gender]
    return hit[k]


# ---------------- 打入「特定场景」 ----------------
pick(P_ORANGE, '男', 0)['name'] = '赵子轩'          # 双打搭档（供测试）
pick(P_ORANGE, '男', 1)['name'] = '钱昊然'
pick(P_ORANGE, '男', 2)['name'] = '刘洋'            # 重名③（与 U12 刘洋 不同组别）
pick(P_ORANGE, '男', 3)['name'] = '陈思远'
pick(P_ORANGE, '男', 3)['gender'] = ''              # 性别为空②
pick(P_GREEN, '男', 0)['name'] = '朱一诺'
pick(P_GREEN, '男', 0)['gender'] = ''               # 性别为空①
pick(P_GREEN, '女', 0)['name'] = '王梓萱'            # 重名②（**同组别**）
pick(P_GREEN, '女', 1)['name'] = '王梓萱'
pick(P_HARD, '男', 0)['name'] = '张伟'              # 重名①（与 U12 张伟 不同组别）
pick(P_B12, '男', 0)['name'] = '张伟'
pick(P_B12, '男', 1)['name'] = '刘洋'
pick(P_G12, '女', 0)['name'] = '彭梦洁'              # 只打单打，不兼双打

# ---------------- 双打安排 ----------------
DOUBLES = [
    ("U10橙球双打(不分性别)", P_ORANGE, 32, None),
    ("U10绿球双打(不分性别)", P_GREEN,  47, 'lone'),
    ("U10标球双打(不分性别)", P_HARD,   25, 'triple'),
    ("U12男子双打",           P_B12,    48, None),
    ("U12女子双打",           P_G12,    40, None),
]

doubles_rows = []     # (双打项目, 队伍名, person)
for dproj, sproj, cnt, special in DOUBLES:
    pool = [p for p in by_proj[sproj] if p['name'] != '彭梦洁']
    chosen = []
    if sproj == P_ORANGE:                      # 固定赵子轩/钱昊然为第 1 队
        chosen += [next(p for p in pool if p['name'] == '赵子轩'),
                   next(p for p in pool if p['name'] == '钱昊然')]
        pool = [p for p in pool if p['name'] not in ('赵子轩', '钱昊然')]
    rnd.shuffle(pool)
    chosen = chosen + pool[:max(0, cnt - len(chosen))]

    prefix = dproj.replace('(不分性别)', '')[:6]
    teams = [chosen[i:i + 2] for i in range(0, len(chosen), 2)]
    if special == 'triple' and len(teams) >= 2:
        teams[0] = teams[0] + teams[-1]        # 第 1 队塞成 3 人
        teams = teams[:-1]
    for ti, team in enumerate(teams, 1):
        tname = "%s%02d队" % (prefix, ti)
        for p in team:
            doubles_rows.append((dproj, tname, p))

# ---------------- 写工作簿 ----------------
wb = openpyxl.Workbook()
wb.remove(wb.active)
thin = Side(style='thin', color='D0D7DE')
border = Border(left=thin, right=thin, top=thin, bottom=thin)
head_fill = PatternFill('solid', fgColor='1F4E79')
head_font = Font(bold=True, color='FFFFFF', size=11)
title_font = Font(bold=True, size=12, color='1F4E79')
WIDTHS = [26, 12, 10, 22, 11, 14, 7, 8, 10, 20, 10, 18, 18]


def write_sheet(sheet_name, project, entries):
    ws = wb.create_sheet(title=sheet_name)
    ws.cell(1, 1, "2026中国小网球城市之星挑战赛全国年度总决赛（CTS2000/CTJ-A1000）  " + project).font = title_font
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(HEADERS))
    for ci, h in enumerate(HEADERS, 1):
        c = ws.cell(2, ci, h)
        c.font = head_font
        c.fill = head_fill
        c.alignment = Alignment(horizontal='center', vertical='center')
        c.border = border
    for ri, (team, p) in enumerate(entries, 3):
        vals = [project, team, p['name'], p['id'], p['birth'], p['phone'],
                p['gender'], p['city'], ('140' if p['age'] == 'U10' else 'M'),
                '城市之星网球俱乐部', '自取', '2026-08-15 10:23', '2026-08-15 10:25']
        for ci, v in enumerate(vals, 1):
            c = ws.cell(ri, ci, v)
            c.border = border
            if ci in (4, 5, 6):
                c.number_format = '@'
    for ci, w in enumerate(WIDTHS, 1):
        ws.column_dimensions[get_column_letter(ci)].width = w
    ws.freeze_panes = 'A3'


for proj, _, _ in SINGLES:                                   # 1~5 单打
    write_sheet(proj, proj, [('', p) for p in by_proj[proj]])

for dproj, sproj, cnt, special in DOUBLES:                   # 6~10 双打
    write_sheet(dproj, dproj, [(t, p) for (dp, t, p) in doubles_rows if dp == dproj])

for proj in [P_ORANGE, P_GREEN, P_HARD, P_B12, P_G12]:       # 11~15 安慰赛（空）
    if '不分性别' in proj:
        cproj = proj.replace('(不分性别)', '').replace('单打', '单打安慰赛') + '(不分性别)'
    else:
        cproj = proj.replace('单打', '单打安慰赛')
    write_sheet(cproj, cproj, [])

OUT = str(Path(__file__).resolve().parent / 'synthetic-players.xlsx')
wb.save(OUT)

# ---------------- 控制台核对 ----------------
groups = {}
for proj, _, _ in SINGLES:
    for p in by_proj[proj]:
        g = p['age'] + '-' + (p['gender'] or '男')
        groups[g] = groups.get(g, 0) + 1
total = sum(len(v) for v in by_proj.values())
rooms = max(-(-total // 2), sum(-(-n // 2) for n in groups.values()))

print("已生成：", OUT)
print("单打：", " / ".join("%s=%d" % (p, len(by_proj[p])) for p, _, _ in SINGLES))
print("球员总数：", total)
print("住宿分组：", groups, "→ 房间数", rooms)
print("奇数住宿组：", [g for g, n in groups.items() if n % 2], "→ 落单", sum(1 for n in groups.values() if n % 2), "间")
print("双打人次：", len(doubles_rows))
print("性别为空：", [p['name'] for v in by_proj.values() for p in v if p['gender'] == ''])
