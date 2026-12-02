#!/usr/bin/env python3
"""Gắn cho mỗi từ trong src/data/words/*.json:
  t = mã chủ đề TOEIC (xem TOPICS)           — chỉ có với từ ưu tiên 1
  p = mức ưu tiên: 1 = hay gặp trong TOEIC, 2 = hữu ích chung, 3 = ít giá trị cho TOEIC

Chạy lại bất cứ lúc nào sau khi thêm từ:  python scripts/tag_toeic.py
Muốn đổi mức ưu tiên của một từ: sửa các danh sách bên dưới rồi chạy lại.
"""
import glob, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# ---- chủ đề → danh sách từ ưu tiên 1 (khớp theo chữ thường, bỏ qua từ không có trong kho) ----
TOPICS = {
  "office": """appointment, arrange, arrangement, assist, assistance, assistant, attach, attached, attend,
    available, cabinet, cancel, colleague, committee, conference, confirm, contact, copy, delay, department,
    desk, director, document, draft, duty, email, employee, envelope, equipment, executive, extension, file,
    form, handle, in charge of, inform, instruction, item, mail, manage, management, manager, meeting,
    message, note, notice, office, official, organize, package, photocopy, post, prepare, presentation,
    print, printer, priority, procedure, process, project, receipt, record, reference, register, remind,
    replace, reply, report, request, require, requirement, reserve, reservation, respond, response,
    responsibility, responsible, schedule, secretary, section, send, session, sign, signature, staff,
    supply, task, team, timetable, urgent, visitor, work, worker, workplace, deadline, agenda, minutes,
    company, business, firm, branch, organization, headquarters, corporation""",
  "hr": """apply, applicant, application, appoint, candidate, career, certificate, colleague, department,
    employ, employee, employer, employment, experience, experienced, expert, hire, interview, job, junior,
    senior, labour, leave, member, membership, opportunity, pension, position, professional, promote,
    promotion, qualification, qualified, qualify, recruit, resign, retire, retirement, salary, skill, skilled,
    staff, training, wage, qualification, unemployment, performance, evaluate, supervisor, reward""",
  "finance": """account, afford, amount, annual, balance, bank, benefit, bill, budget, cash, charge, cheque,
    cost, credit, credit card, debt, deposit, discount, dollar, earn, economic, economy, expense, expensive,
    fee, finance, financial, fund, income, increase, insurance, invest, investment, loan, owe, pay, payment,
    pension, price, profit, purchase, rate, receipt, reduce, reduction, refund, revenue, salary, save, saving,
    stock, tax, total, value, valuable, wealth, estimate, fare, expenditure, cheap, afford, accurate""",
  "marketing": """advertise, advertisement, advertising, brand, campaign, client, commercial, compete,
    competition, competitive, consumer, customer, demand, distribute, distribution, export, import, launch,
    market, marketing, media, product, promote, promotion, publicity, publish, sale, sample, survey, target,
    trade, trend, brochure, popular, release, range, variety, feature, edition, offer, order, purchase,
    retail, shopping, goods, supply, buyer, publication""",
  "operations": """assemble, capacity, container, deliver, delivery, device, engine, engineer, engineering,
    equipment, factory, goods, industrial, industry, inspect, install, machine, machinery, maintain,
    manufacture, manufacturer, manufacturing, material, measure, method, operate, operation, output,
    package, packaging, packet, produce, producer, product, production, quality, quantity, repair, replace,
    safety, shipment, standard, store, supply, technical, technique, tool, transport, vehicle, warehouse,
    process, procedure, unit, efficient, efficiently, handle, load, unload""",
  "travel": """abroad, accommodation, airport, arrival, arrive, baggage, board, on board, book, cancel,
    customs, delay, departure, destination, flight, fare, guide, hotel, journey, luggage, passenger,
    passport, platform, railway, reservation, reserve, resort, route, schedule, taxi, ticket, tour, tourist,
    track, traffic, train, transport, travel, traveller, trip, vacation, visa, visit, aircraft, check, gate,
    pilot, ship, subway, underground, destination, insurance, itinerary""",
  "service": """apologize, assist, assistance, attention, complain, complaint, customer, client, deliver,
    delivery, deal with, disappointed, disappointing, exchange, guarantee, help, helpful, inconvenience,
    order, pleased, polite, promptly, prompt, provide, quality, receipt, refund, refuse, replace, reply,
    representative, request, respond, response, satisfaction, satisfied, satisfy, service, suggest,
    suggestion, thank, warranty, welcome, appreciate, courtesy, grateful, regret, return""",
  "legal": """agreement, approve, approval, authority, ban, claim, comply, conduct, contract, court, deny,
    document, enforce, entitle, federal, government, illegal, law, lawyer, legal, legally, licence, license,
    permit, permission, policy, prohibit, regulation, restrict, restriction, rule, term, terms, valid,
    violate, witness, attorney, committee, council, authorize, requirement, obligation, regulate, tax""",
  "tech": """access, application, automatic, automatically, battery, cable, click, code, computer, connect,
    connection, data, device, digital, download, electronic, electric, electrical, file, install, internet,
    keyboard, laptop, monitor, network, online, password, program, screen, search, security, software,
    system, technology, telephone, upgrade, update, user, web, website, install, switch, plug, mobile,
    network, database, backup, function, feature, version, virus""",
  "facilities": """address, apartment, area, building, ceiling, construction, construct, corner, decorate, elevator,
    entrance, estate, exit, facility, floor, furniture, garage, hall, housing, interior, landscape, lease,
    location, locate, located, lobby, neighbourhood, premises, property, rent, rented, renovate, repair,
    room, space, tenant, utility, wall, window, yard, district, nearby, adjacent, vacant, parking, site""",
  "events": """announce, attend, audience, award, ceremony, celebrate, celebration, conference, event,
    exhibit, exhibition, festival, guest, host, invitation, invite, menu, meal, performance, presentation,
    register, registration, reception, restaurant, seat, speaker, speech, lecture, workshop, entertain,
    entertainment, banquet, catering, gathering, occasion, participant, participate, appear""",
  "general": """according to, accurate, accurately, achieve, achievement, additional, adequate, adjust,
    advance, in advance, advantage, affect, aim, alternative, annual, anticipate, appropriate,
    approximately, aspect, assume, assure, attempt, authority, aware, average, base, based on, basic,
    benefit, brief, briefly, capable, careful, carefully, category, cause, certain, challenge, circumstance,
    clear, clearly, combine, commit, commitment, complete, completely, complex, concern, concerned,
    conclude, conclusion, condition, confident, consider, considerable, considerably, consistent,
    contribute, contribution, convenient, currently, decline, decrease, define, demonstrate, depend,
    detail, determine, develop, development, differ, effect, effective, effectively, efficient, emphasize,
    enable, encourage, ensure, essential, establish, evaluate, evidence, exceed, except, exception,
    expand, expect, expected, extend, extensive, factor, focus, follow, following, frequent, frequently,
    generate, generally, however, identify, impact, improve, improvement, include, including, indicate,
    individual, influence, initial, initially, intend, involve, issue, likely, limit, limited, maintain,
    major, majority, mention, merely, moreover, necessary, nevertheless, objective, obtain, obvious,
    occur, option, otherwise, overall, particular, particularly, potential, previous, previously, primarily,
    primary, prior, proceed, progress, promptly, properly, proposal, propose, provide, provided, recent,
    recently, reflect, regarding, regardless, relevant, rely on, remain, remove, represent, resolve,
    resource, result, reveal, review, revise, significant, significantly, similar, solution, specific,
    specifically, strategy, substantial, substantially, succeed, success, successful, successfully, sufficient,
    suitable, summary, take place, therefore, thorough, thoroughly, unfortunately, unless, urgent, various,
    vary, whereas, within, valid, due, due to, in order to, in addition (to), as well (as), regarding,
    apart from, aside from, instead of, rather than, prefer, preference, estimate, anticipate, enhance,
    originally, eventually, apparently, definitely, consequently, subsequently, in case, take part,
    because of, such as, so that, as soon as, look forward to, take over, find out, free, show, number,
    look after, look for, deal with, take advantage of, take action, pay attention, in charge of""",
}

# ---- ưu tiên 3: ít giá trị cho TOEIC (chủ đề đời thường / từ quá cơ bản) ----
LOW_TOPICS = """animal, ankle, apple, arm, aunt, baby, bacteria, beak, beard, beef, beer, bicycle, bird, biscuit,
  black, blonde, blue, boot, bowl, boy, boyfriend, bread, breast, brother, brown, bubble, bullet, bush, butter,
  cake, candy, carrot, castle, cat, cheek, cheese, chest, chew, chicken, chin, chocolate, cigarette, cloud,
  coal, coffee, coin, cousin, cow, cream, crown, dad, daughter, dog, drum, ear, egg, elbow, eye, father,
  feather, finger, fish, flesh, flour, flower, foot, fork, fridge, fruit, fur, girl, girlfriend, glove, god,
  gold, grandchild, granddaughter, grandfather, grandmother, grandparent, grandson, grass, gray, green, grey,
  hair, hat, heaven, heel, hell, hip, horn, horse, ice, ice cream, insect, jacket, jam, jeans, jelly, kiss, knee,
  knife, lemon, lip, lung, milk, mine, moon, mother, mouth, mud, mum, muscle, nail, neck, nephew, niece, nose,
  nut, onion, orange, pale, pan, pants, pencil, pepper, pet, pig, pill, pink, pint, potato, priest, prince,
  princess, purple, queen, red, rice, salad, salt, sand, sheep, shirt, shoe, sister, skin, skirt, sky, snake,
  snow, sock, son, soup, spider, spoon, star, stomach, sugar, summer, sun, sweater, thumb, toe, tomato, tongue,
  tooth, towel, toy, tree, uncle, underwear, white, wife, wine, wing, winter, wood, wooden, wool, wrist, yellow,
  autumn, spring, january, february, march, april, may, june, july, august, september, october, november,
  december, monday, tuesday, wednesday, thursday, friday, saturday, sunday, yeah, hi, hello, bye, goodbye, oh, ok,
  zero, ugly, naked, pregnant, kick, punch, swear, swearing, sew, sewing, knit, knitted, knitting, weapon, gun,
  bomb, murder, rob, kill, killing, sex, sexual, sexually, cancer, alcohol, alcoholic, drunk, gamble, gambling,
  bet, betting, cigarette, smoking, kiss, funeral, prayer, worship, religion, religious, holy, spiritual,
  devil, ghost, magic, mystery, mysterious, horror, romantic, lover"""

BASIC_Z = 5.6  # từ phổ biến hơn mức này mà không thuộc nhóm ưu tiên 1: coi là đã biết (the, he, in, would...)


def norm(w):
    """'approve (of)' → 'approve'; 'actor, actress' → 'actor'; 'lot: a lot (of))' giữ nguyên phần chữ"""
    w = re.sub(r"\s*\(.*?\)", "", w.strip().lower())
    return re.split(r"[,/]", w)[0].strip()


def split(s):
    return {x.strip().lower() for x in s.replace("\n", " ").split(",") if x.strip()}


def main():
    topic_of = {}
    for t, s in TOPICS.items():
        for w in split(s):
            topic_of.setdefault(w, t)  # từ ở nhiều chủ đề: lấy chủ đề khai báo đầu tiên
    low = split(LOW_TOPICS)

    tot = {1: 0, 2: 0, 3: 0}
    matched = set()
    for path in sorted(glob.glob(os.path.join(ROOT, "src/data/words/*.json"))):
        data = json.load(open(path, encoding="utf-8"))
        for w in data:
            key = norm(w["word"])
            if w.get("p") == 1 and w.get("t") and w.get("src") == "toeic":
                tot[1] += 1  # từ TOEIC thêm tay: giữ nguyên
                continue
            if key in topic_of:
                w["p"], w["t"] = 1, topic_of[key]
                matched.add(key)
            else:
                w.pop("t", None)
                w["p"] = 3 if (key in low or w.get("z", 4.4) >= BASIC_Z) else 2
            tot[w["p"]] += 1
        json.dump(data, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        open(path, "a").write("\n")
    print("Ưu tiên 1/2/3:", tot[1], tot[2], tot[3])
    missing = sorted(set(topic_of) - matched)
    print(f"{len(missing)} từ trong danh sách chủ đề chưa có trong kho (nên thêm vào file từ TOEIC):")
    print(", ".join(missing))


if __name__ == "__main__":
    sys.exit(main())
