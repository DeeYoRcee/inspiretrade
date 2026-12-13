#!/usr/bin/env python3
"""P117 — insert the Tasks i18n keys into all 4 language blocks of
language-context.tsx, anchored on each block's unique frameAwardNote line."""
import re

P = "client/src/lib/language-context.tsx"

KEYS = {
    "en": {
        "tasksTitle": "Tasks",
        "tasksHint": "Complete simple promo tasks and earn XP — rewards are granted automatically, once per task.",
        "tasksComplete": "Complete Task",
        "tasksCompleted": "Completed",
        "tasksClaimOk": "Task completed! +{n} XP",
        "tasksAlready": "You already completed this task.",
        "tasksNone": "No tasks available right now — check back soon.",
        "tasksInactive": "Inactive",
        "adminTasksTab": "Tasks",
        "adminTasksHint": "Create, edit, activate or delete Rewards tasks. Completions and XP paid are counted per task.",
        "adminTaskNew": "New task",
        "adminTaskEdit": "Edit",
        "adminTaskSave": "Save task",
        "adminTaskSaved": "Task saved",
        "adminTaskDeleted": "Task deleted",
        "adminTaskDelete": "Delete",
        "adminTaskActivate": "Activate",
        "adminTaskDeactivate": "Deactivate",
        "adminTaskCompletions": "Completions",
        "adminTaskXpPaid": "XP paid",
        "adminTaskTitle": "Title",
        "adminTaskDesc": "Description",
        "adminTaskPlatform": "Platform",
        "adminTaskUrl": "External URL",
        "adminTaskXp": "XP reward",
        "adminTaskActive": "Active (visible in Rewards → Tasks)",
        "adminTaskList": "Tasks",
    },
    "ru": {
        "tasksTitle": "Задания",
        "tasksHint": "Выполняйте простые промо-задания и получайте XP — награда начисляется автоматически, один раз за задание.",
        "tasksComplete": "Выполнить",
        "tasksCompleted": "Выполнено",
        "tasksClaimOk": "Задание выполнено! +{n} XP",
        "tasksAlready": "Это задание уже выполнено.",
        "tasksNone": "Сейчас заданий нет — загляните позже.",
        "tasksInactive": "Неактивно",
        "adminTasksTab": "Задания",
        "adminTasksHint": "Создание, редактирование, включение и удаление заданий Rewards. Выполнения и начисленные XP считаются по каждому заданию.",
        "adminTaskNew": "Новое задание",
        "adminTaskEdit": "Изменить",
        "adminTaskSave": "Сохранить",
        "adminTaskSaved": "Задание сохранено",
        "adminTaskDeleted": "Задание удалено",
        "adminTaskDelete": "Удалить",
        "adminTaskActivate": "Включить",
        "adminTaskDeactivate": "Отключить",
        "adminTaskCompletions": "Выполнений",
        "adminTaskXpPaid": "XP выдано",
        "adminTaskTitle": "Название",
        "adminTaskDesc": "Описание",
        "adminTaskPlatform": "Платформа",
        "adminTaskUrl": "Внешняя ссылка",
        "adminTaskXp": "Награда XP",
        "adminTaskActive": "Активно (видно в Rewards → Задания)",
        "adminTaskList": "Задания",
    },
    "uz": {
        "tasksTitle": "Vazifalar",
        "tasksHint": "Oddiy promo vazifalarni bajarib XP oling — mukofot avtomatik beriladi, har vazifa uchun bir marta.",
        "tasksComplete": "Bajarish",
        "tasksCompleted": "Bajarildi",
        "tasksClaimOk": "Vazifa bajarildi! +{n} XP",
        "tasksAlready": "Bu vazifa allaqachon bajarilgan.",
        "tasksNone": "Hozir vazifa yo'q — keyinroq qayta tekshiring.",
        "tasksInactive": "Nofaol",
        "adminTasksTab": "Vazifalar",
        "adminTasksHint": "Rewards vazifalarini yaratish, tahrirlash, yoqish va o'chirish. Bajarilishlar va berilgan XP har vazifa bo'yicha hisoblanadi.",
        "adminTaskNew": "Yangi vazifa",
        "adminTaskEdit": "Tahrirlash",
        "adminTaskSave": "Saqlash",
        "adminTaskSaved": "Vazifa saqlandi",
        "adminTaskDeleted": "Vazifa o'chirildi",
        "adminTaskDelete": "O'chirish",
        "adminTaskActivate": "Yoqish",
        "adminTaskDeactivate": "O'chirish (nofaol)",
        "adminTaskCompletions": "Bajarilishlar",
        "adminTaskXpPaid": "Berilgan XP",
        "adminTaskTitle": "Sarlavha",
        "adminTaskDesc": "Tavsif",
        "adminTaskPlatform": "Platforma",
        "adminTaskUrl": "Tashqi havola",
        "adminTaskXp": "XP mukofot",
        "adminTaskActive": "Faol (Rewards → Vazifalarda ko'rinadi)",
        "adminTaskList": "Vazifalar",
    },
    "ar": {
        "tasksTitle": "المهام",
        "tasksHint": "أنجز مهام ترويجية بسيطة واربح نقاط الخبرة — تُمنح المكافأة تلقائيًا ومرة واحدة لكل مهمة.",
        "tasksComplete": "إكمال المهمة",
        "tasksCompleted": "مكتملة",
        "tasksClaimOk": "تم إكمال المهمة! +{n} XP",
        "tasksAlready": "لقد أكملت هذه المهمة بالفعل.",
        "tasksNone": "لا توجد مهام حاليًا — عد لاحقًا.",
        "tasksInactive": "غير نشطة",
        "adminTasksTab": "المهام",
        "adminTasksHint": "إنشاء مهام المكافآت وتعديلها وتفعيلها وحذفها. تُحسب الإكمالات وXP الممنوحة لكل مهمة.",
        "adminTaskNew": "مهمة جديدة",
        "adminTaskEdit": "تعديل",
        "adminTaskSave": "حفظ المهمة",
        "adminTaskSaved": "تم حفظ المهمة",
        "adminTaskDeleted": "تم حذف المهمة",
        "adminTaskDelete": "حذف",
        "adminTaskActivate": "تفعيل",
        "adminTaskDeactivate": "تعطيل",
        "adminTaskCompletions": "الإكمالات",
        "adminTaskXpPaid": "XP الممنوحة",
        "adminTaskTitle": "العنوان",
        "adminTaskDesc": "الوصف",
        "adminTaskPlatform": "المنصة",
        "adminTaskUrl": "الرابط الخارجي",
        "adminTaskXp": "مكافأة XP",
        "adminTaskActive": "نشطة (تظهر في Rewards ← المهام)",
        "adminTaskList": "المهام",
    },
}

s = open(P).read()
anchors = {
    "en": 'frameAwardNote: "Special award — visible to everyone, equippable only on accounts InspireTrade grants it to. No purchase, no level unlocks it.",',
    "ru": 'frameAwardNote: "Особая награда — видна всем, но надевается только на аккаунтах, которым InspireTrade её выдал. Не покупается и не открывается уровнем.",',
    "uz": 'frameAwardNote: "Maxsus mukofot — hamma ko\'radi, lekin faqat InspireTrade bergan akkauntda taqiladi. Sotib olib yoki daraja bilan ochilmaydi.",',
    "ar": 'frameAwardNote: "جائزة خاصة — يراها الجميع، وتُلبس فقط على الحسابات التي منحتها InspireTrade. لا تُشترى ولا تُفتح بالمستوى.",',
}
for lang, anchor in anchors.items():
    assert anchor in s, f"anchor missing for {lang}"
    block = "".join(
        f"\n    {k}: {v!r},".replace("'", '"') if '"' not in v else f"\n    {k}: \"{v}\","
        for k, v in KEYS[lang].items()
    )
    # careful formatting: build lines manually (escape double quotes not needed here)
    lines = "".join([f"\n    {k}: \"{v}\"," for k, v in KEYS[lang].items()])
    s = s.replace(anchor, anchor + lines, 1)

open(P, "w").write(s)
print("i18n keys inserted:", {k: len(v) for k, v in KEYS.items()})
