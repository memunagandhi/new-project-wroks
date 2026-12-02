"""Fictional demo data: three branches, eight services and which branch offers which."""

SERVICES = [
    ("checkups-and-cleaning", "Check-ups and cleaning", "A routine examination and professional cleaning.", "A dentist examines your teeth and gums and a hygienist cleans them. We will tell you what we find and what, if anything, we recommend."),
    ("fillings", "Fillings", "Repairing teeth affected by decay.", "If a tooth has decay, the dentist can remove it and restore the tooth with a filling. We explain the options before any treatment."),
    ("root-canal-treatment", "Root canal treatment", "Treatment for an infected or badly damaged tooth.", "Root canal treatment removes infected tissue from inside a tooth so the tooth can be kept. Whether it is suitable depends on an examination."),
    ("childrens-dentistry", "Children's dentistry", "Dental care for children in a calm setting.", "Check-ups and preventive care for children, with time to explain things in a way they understand."),
    ("teeth-whitening", "Teeth whitening", "Professional whitening for suitable teeth.", "Whitening is available when a dentist has confirmed your teeth and gums are suitable. Results vary from person to person."),
    ("braces-and-aligners", "Braces and aligners", "Straightening teeth with braces or clear aligners.", "A consultation looks at your teeth and explains which options may suit you and how long treatment can take."),
    ("dental-implants", "Dental implants", "Replacing a missing tooth with an implant.", "Implants are one way to replace missing teeth. A dentist will assess whether they are suitable and explain the steps."),
    ("emergency-dental-care", "Emergency dental care", "Help with sudden dental pain or injury.", "If you have sudden pain or a dental injury, send an enquiry or call the branch. For a serious injury or swelling that affects breathing or swallowing, go to a hospital emergency department."),
]
BRANCHES = [
    ("adajan", "Smile Harbour Dental, Adajan", "Surat", "Adajan", "00 Sample Road, Adajan, Surat 395009", "+91 00000 00001", "910000000001",
     "Our Adajan branch has a split-shift timetable, with a break in the afternoon.", [0, 1, 2, 3, 4, 5, 6, 7], {0: [("09:00", "13:00"), ("16:00", "20:00")], 1: [("09:00", "13:00"), ("16:00", "20:00")], 2: [("09:00", "13:00"), ("16:00", "20:00")], 3: [("09:00", "13:00"), ("16:00", "20:00")], 4: [("09:00", "13:00"), ("16:00", "20:00")], 5: [("09:00", "13:00"), ("16:00", "20:00")]}),
    ("vesu", "Smile Harbour Dental, Vesu", "Surat", "Vesu", "00 Sample Avenue, Vesu, Surat 395007", "+91 00000 00002", "910000000002",
     "A compact branch in Vesu, open through the day on weekdays.", [0, 1, 3, 4, 5], {0: [("10:00", "19:00")], 1: [("10:00", "19:00")], 2: [("10:00", "19:00")], 3: [("10:00", "19:00")], 4: [("10:00", "19:00")], 5: [("10:00", "14:00")]}),
    ("alkapuri", "Smile Harbour Dental, Alkapuri", "Vadodara", "Alkapuri", "00 Sample Street, Alkapuri, Vadodara 390007", "+91 00000 00003", "910000000003",
     "Our Vadodara branch, with limited hours on Sundays.", [0, 1, 2, 3, 4, 5, 6], {0: [("09:30", "18:30")], 1: [("09:30", "18:30")], 2: [("09:30", "18:30")], 3: [("09:30", "18:30")], 4: [("09:30", "18:30")], 5: [("09:30", "18:30")], 6: [("10:00", "13:00")]}),
]


def seed(db):
    for i, (slug, name, summary, desc) in enumerate(SERVICES, 1):
        db.execute("INSERT INTO services (id, slug, name, summary, description) VALUES (?,?,?,?,?)", (i, slug, name, summary, desc))
    for i, (slug, name, city, area, address, phone, wa, intro, service_idx, hours) in enumerate(BRANCHES, 1):
        db.execute("INSERT INTO branches (id, slug, name, city, area, address, phone, whatsapp, map_url, intro) VALUES (?,?,?,?,?,?,?,?,?,?)",
                   (i, slug, name, city, area, address, phone, wa, "https://www.google.com/maps/search/?api=1&query=" + address.replace(" ", "+"), intro))
        for s in service_idx:
            db.execute("INSERT INTO branch_services (branch_id, service_id) VALUES (?,?)", (i, s + 1))
        for wd, slots in hours.items():
            for o, c in slots:
                db.execute("INSERT INTO hours (branch_id, weekday, opens, closes) VALUES (?,?,?,?)", (i, wd, o, c))
