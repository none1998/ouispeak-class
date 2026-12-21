// ============================================================
// "Ma vie à Paris" — the STORY (version 2: Pauline Chevalier, 7e arrondissement)
// The heroine: Pauline Chevalier, 25, has just moved into a flat in the 7th arrondissement.
// Narration in Georgian (first person: "მე"), all dialogue in French, no translations.
// Day 1 written by the teacher. Next days: added here when they are written (READY = how many days are playable).
//
// Scene fields:
//   place, time (matin/midi/soir/nuit), mood, weather, image (a picture only for this scene), flag (set when the scene is seen), box: "top" (text box at the top, when the bottom of the picture is important), narration (Georgian), think (string or list),
//   lines [{who, fr}], choices [{fr, action?, replies:[{who, fr}], think?, after?, flag?, consequence?, rel?}],
//   music: "cozy" = the cozy café music starts (and keeps playing in the next scenes) · music: "stop" = it stops
//   sfx: "sonnette" = the door bell (with music: "stop" the music ends softly just after the bell)
//   choice.face = "catherine" → in a split screen, that person's face in the circle
//   meet: ["helene"] → that person appears in the characters (seen on a photo, etc.)
//   image can depend on a choice: "{the_coco:img/a.jpg|img/b.jpg}"
//   music: "joyeux" | "triste" | "tension" | "horreur" | "drama" | "cozy" | "pluie" | "reve" | "mystere" | "poursuite" (keeps playing until another music or "stop")
//   song: { audio, lyrics: "audio/mavie/paroles-xxx.txt", singer, who: "chloe", moods?: [...] } → karaoke + tap game + the singer's faces
//   choice.reflect = { image, music: "cozy", thoughts: [short thoughts in French], slot?: ms per thought (10500) } = a quiet moment of about 1 minute
//   major: true = a BIG choice: the screen splits in two (choice: icon = Font Awesome name, img = its picture)
//   requires / unless (flag) = alternative versions, alt: true = alternative of the scene before (not counted twice)
// "who": "pauline" = the heroine herself (her bubble is on the right).
// Pictures: frontend/img/mavie/ — places in IMAGES, characters in CHARS[].faces (one picture per expression).
// A line can say how the person looks: mood: "smiling" | "doubted" | "angry" | "crying" | "disgusted" (default "normal").
// ============================================================
window.MAVIE_STORY = (function () {
    "use strict";

    const HERO = { id: "pauline", name: "Pauline Chevalier", age: 25 };

    // ---------- the characters (more will be added with the next days) ----------
    const CHARS = {
        pauline: { name: "Pauline", me: true, role: "მე", faces: { normal: "img/mavie/pauline-normal.jpg", smiling: "img/mavie/pauline-smiling.jpg", doubted: "img/mavie/pauline-doubted.jpg", angry: "img/mavie/pauline-angry.jpg", crying: "img/mavie/pauline-crying.jpg", disgusted: "img/mavie/pauline-disgusted.jpg" },
            bio: "Pauline Chevalier, 25, the heroine. She has just moved into a small flat in the 7th arrondissement of Paris after a difficult period.",
            look: { bg: "#e7e3f4", skin: "#f3d2b8", hair: "#6b4226", style: "long", top: "#3b5ba9", acc: ["scarf"] } },
        catherine: { name: "Madame Robert", role: "მეზობელი, 67 წლის", faces: { normal: "img/mavie/catherine-normal.jpg", smiling: "img/mavie/catherine-smiling.jpg", doubted: "img/mavie/catherine-doubted.jpg", angry: "img/mavie/catherine-angry.jpg", crying: "img/mavie/catherine-crying.jpg", disgusted: "img/mavie/catherine-disgusted.jpg" },
            bio: "Catherine Robert, 67, the curious neighbour who has lived in the building for almost twenty years. Talkative, warm, knows everybody and everything in the building.",
            look: { bg: "#f6d7c3", skin: "#f1c9a8", hair: "#d5d9e0", style: "bun", top: "#8c3b5a", acc: ["glasses", "pearls"] } },
        thomas: { name: "Thomas", role: "მიმტანი კაფეში", faces: { normal: "img/mavie/thomas-normal.jpg", smiling: "img/mavie/thomas-smiling.jpg", doubted: "img/mavie/thomas-doubted.jpg", angry: "img/mavie/thomas-angry.jpg", crying: "img/mavie/thomas-crying.jpg", disgusted: "img/mavie/thomas-disgusted.jpg" },
            bio: "Thomas Bernard, 28, the waiter of the café downstairs. Friendly, smiling, knows the regulars.",
            look: { bg: "#f3e3cf", skin: "#f1c9a8", hair: "#8a5a35", style: "short", top: "#334155", acc: ["apron", "stubble"] } },
        // Pauline doesn't know her name yet: "alias" is shown until the flag "knows" is set
        chloe: { name: "Chloé", alias: "La fille rousse", knows: "knows_chloe", role: "კაფეში დამეჯახა", roleKnown: "ზედა სართულის მეზობელი, 21 წლის", faces: { normal: "img/mavie/chloe-normal.jpg", smiling: "img/mavie/chloe-smiling.jpg", doubted: "img/mavie/chloe-doubted.jpg", angry: "img/mavie/chloe-angry.jpg", crying: "img/mavie/chloe-crying.jpg", disgusted: "img/mavie/chloe-disgusted.jpg" },
            bio: "Chloé Bernard, 21, red hair, green jacket. Bumped into Pauline at the café door. Proud and prickly.",
            look: { bg: "#e5efd9", skin: "#f3d2b8", hair: "#c2501f", style: "long", top: "#4d6b35", acc: ["freckles"] } },
        helene: { name: "Hélène Robert", role: "კატრინის ქალიშვილი, 35 წლის", faces: { normal: "img/mavie/helene-normal.jpg", smiling: "img/mavie/helene-smiling.jpg", doubted: "img/mavie/helene-doubted.jpg", angry: "img/mavie/helene-angry.jpg", crying: "img/mavie/helene-crying.jpg", disgusted: "img/mavie/helene-disgusted.jpg" },
            bio: "Hélène Robert, 35, Catherine's daughter. Short black hair, yellow scarf, green cardigan. Hasn't visited her mother since Henri's funeral.",
            look: { bg: "#e7f0e0", skin: "#f1d1b5", hair: "#1f1f24", style: "short", top: "#3f7d4f", acc: ["scarf"] } },
        // not in the story yet — shown as "???" until Pauline meets them
        julien:   { name: "Julien Moreau",    age: 36, role: "" },
        nicolas:  { name: "Nicolas Petit",    age: 52, role: "" },
        antoine:  { name: "Antoine Laurent",  age: 31, role: "" },
        philippe: { name: "Philippe Michel",  age: 64, role: "" },
        nathalie: { name: "Nathalie Laurent", age: 51, role: "" },
        manon:    { name: "Manon Richard",    age: 19, role: "" },
        valerie:  { name: "Valérie Petit",    age: 46, role: "" }
    };

    // pictures from the teacher (frontend/img/mavie/...). Empty = the drawn picture is used.
    // "place" for every time of day, or "place-time" for one time only (matin / midi / soir / nuit).
    const IMAGES = {
        appart: "img/mavie/appart.jpg",
        escalier: "img/mavie/porte.jpg",
        cafe: "img/mavie/cafe.jpg",
        catherine: "img/mavie/catherine-salon.jpg",
        home: "img/mavie/cafe-fenetre.jpg",   // the picture of the game's menu
    };

    // the 10 places to discover (order = order in the menu)
    const PLACES = ["appart", "escalier", "cafe", "catherine", "rue", "boulangerie", "marche", "metro", "parc", "seine", "musee"];
    const TIMES = ["matin", "midi", "soir", "nuit"];

    // ---------- the days ----------
    const READY = 4;   // days that can be played now
    const PLAN = [
        { d: 1, title: "Un matin froid", endPlace: "cafe", endTime: "matin", flags: { drink_cafe: "made herself a coffee", drink_the: "made herself a tea", invited_catherine: "invited Madame Robert in right away", excuse_catherine: "wanted to say goodbye because the flat was messy", helped_chloe: "helped the red-haired girl (Chloé) pick up her papers at the café — Chloé was rude", ignored_chloe: "did not help the red-haired girl (Chloé) who bumped into her at the café", read_book: "read a book at the café", listened_music: "listened to music looking out of the café window" } },
        { d: 2, title: "Une visite nocturne", endPlace: "appart", endTime: "nuit", flags: { opened_door: "opened the door at 4 a.m. right away", waited_door: "stayed silent behind the door (was scared, thought of taking a knife)", cat_home: "took in a lost black cat (red collar) for the night", knows_chloe: "the cat belongs to Chloé (the red-haired girl), who lives upstairs", cancel_catherine: "cancelled the coffee with Catherine to go to the café with Chloé", cancel_chloe: "cancelled the café with Chloé to have coffee with Catherine" } },
        { d: 3, title: "{cancel_catherine:Premier concert|Seize heures douze}", endPlace: "{cancel_catherine:cafe|catherine}", endTime: "{cancel_catherine:soir|matin}", endImage: "{cancel_catherine:img/mavie/bistro-scene.jpg|img/mavie/catherine-salon.jpg}", flags: { cafe_cerise: "coffee + cherry cake at Catherine's", the_coco: "tea + coconut cake at Catherine's", horloges_proposees: "offered to restart Catherine's stopped clocks (she refused)", corrige_helene: "told Catherine she is Pauline, not Hélène", joue_helene: "answered as Hélène (Catherine's daughter) to comfort her", invite_appart: "invited Catherine to come and see her old apartment", c_creme: "café crème at the café with Chloé", c_chocolat: "hot chocolate at the café with Chloé", c_chante_seule: "told Chloé she sings alone at home", c_timide: "told Chloé she is too shy to sing in public", pauline_chante: "sang in Chloé's place on the café's little stage (Friday evening)", chloe_chante: "let Chloé sing on the café's stage despite her fever", lettres_henri: "Catherine receives a letter signed 'H.' every week since Henri's death (3 years); she believes it is Henri. SECRET (do not reveal yet): the letters are written by Hélène, her daughter. This morning's letter mentions Pauline ('a pretty first name')." } },
        { d: 4, title: "Les toits de Paris", endPlace: "cafe", endTime: "nuit", endImage: "img/mavie/cafe-nuit.jpg", flags: { d4_cafe: "strong coffee on a rainy morning", d4_lait: "hot milk with honey and cinnamon on a rainy morning", whisky_oui: "drank a sip of Chloé's grandfather's whisky on the rooftop", whisky_non: "refused the whisky on the rooftop (tea from Chloé's thermos)", suivi_ombre: "followed the mysterious man in black who posts the 'H.' letters — he saw them and they lost him; back in the hall they found his letter in Catherine's mailbox; at the end Thomas wrote 'Vous venez ?' and Chloé answered 'Oui, on arrive !' (then they go to Thomas, who gives Pauline the envelope too)", lettre_lue: "read the letter in Catherine's mailbox: 'Ma belle, comme tu me manques. Si seulement je pouvais venir te serrer encore dans mes bras. Mais ne t'inquiète pas, ce moment viendra bientôt… — H.' and put it back", lettre_laissee: "left the letter in Catherine's mailbox without reading it", chez_thomas: "went to see Thomas instead of following the person in black: the person came to the café asking about Pauline and left an envelope 'Pour Pauline — H.'", lettre_ouverte: "opened the envelope: 'Ne dites rien à Catherine. Pas encore. — H.'", lettre_fermee: "kept the envelope closed until tomorrow", d4_pardon: "Chloé forgave Pauline for cancelling; Pauline learned Thomas is her brother and that she sings at the café every Friday" } }
    ];

    // ---------- DAY 1 ----------
    const DAY1 = [
        { id: "reveil", place: "appart", time: "matin", mood: "cozy", music: "cozy",
          narration: "დილის სუსხმა 7 საათზე გამაღვიძა. ძალიან მციოდა და საწოლიდან ადგომის არანაირი სურვილი არ მქონდა.",
          think: ["Je dois me lever… J'ai plein de choses à faire.", "Il fait très froid, je vais me préparer quelque chose de chaud."],
          choices: [
            { fr: "Je me prépare un café.", flag: "drink_cafe" },
            { fr: "Je me prépare un thé.", flag: "drink_the" }
          ] },

        { id: "plaid_cafe", place: "appart", time: "matin", mood: "cozy", requires: "drink_cafe", image: "img/mavie/cuisine-cafe.jpg", sfx: "sonnette", music: "stop",
          narration: "ცხელი ყავა მოვიმზადე, დივანზე მოვთავსდი, თბილი პლედი მოვიცვი და ფანჯარაში ყურება და ფიქრი დავიწყე, როცა უეცრად ჩემს კარზე ვიღაცამ დააკაკუნა.",
          next: "კარის გაღება" },
        { id: "plaid_the", place: "appart", time: "matin", mood: "cozy", unless: "drink_cafe", alt: true, image: "img/mavie/cuisine-the.jpg", sfx: "sonnette", music: "stop",
          narration: "ცხელი ჩაი მოვიმზადე, დივანზე მოვთავსდი, თბილი პლედი მოვიცვი და ფანჯარაში ყურება და ფიქრი დავიწყე, როცა უეცრად ჩემს კარზე ვიღაცამ დააკაკუნა.",
          next: "კარის გაღება" },

        { id: "porte", place: "escalier", time: "matin", mood: "mystery",
          narration: "კარი გავაღე და რადგან ამ ბინაში წინა დღის გადმოსული ვიყავი, ჩემთვის უცხო, 70 წლამდე ქალბატონი დავინახე.",
          lines: [{ who: "catherine", fr: "Bonjour madame. Vous venez d'emménager ici, non ?" }],
          choices: [
            { fr: "Bonjour, vous êtes qui ?",
              replies: [
                { who: "catherine", mood: "smiling", fr: "Pardon, je ne me suis pas présentée. Je suis madame Robert, Catherine. Je voulais juste faire connaissance avec vous." },
                { who: "pauline", mood: "smiling", fr: "D'accord, moi je m'appelle Pauline. Pauline Chevalier." },
                { who: "catherine", mood: "smiling", fr: "Joli prénom." }
              ] },
            { fr: "Bonjour. Oui, hier.",
              replies: [
                { who: "catherine", fr: "D'accord, je voulais juste faire connaissance avec vous." },
                { who: "pauline", mood: "smiling", fr: "D'accord, moi je m'appelle Pauline. Pauline Chevalier." },
                { who: "catherine", mood: "smiling", fr: "Joli prénom." }
              ] }
          ] },

        { id: "inviter", place: "escalier", time: "matin", mood: "cozy",
          think: "Mon appartement est en désordre… Je l'invite à entrer ou je lui dis au revoir ?",
          choices: [
            { fr: "Inviter à la maison", action: true, flag: "invited_catherine", rel: { catherine: 1 },
              replies: [
                { who: "pauline", mood: "smiling", fr: "Entrez, je vous propose un petit café ?" },
                { who: "catherine", mood: "smiling", fr: "Oh, avec plaisir ! Merci beaucoup." }
              ] },
            { fr: "Lui dire au revoir", action: true, flag: "excuse_catherine",
              replies: [
                { who: "pauline", mood: "doubted", fr: "J'allais vous inviter, mais… il y a le bordel chez moi. C'est un peu compliqué aujourd'hui." },
                { who: "catherine", mood: "smiling", fr: "Mais ce n'est pas grave ! Chez moi, il y a encore plus de bordel… Allez, je rentre deux minutes." }
              ] }
          ] },

        { id: "entre", place: "appart", time: "matin", mood: "cozy",
          narration: "მადამ რობერი ბინაში შემოდის და ცნობისმოყვარე თვალით ათვალიერებს ჩემს გაუხსნელ ყუთებს.",
          lines: [
            { who: "pauline", fr: "Vous prenez un café avec moi, ou vous préférez le thé ?" },
            { who: "catherine", mood: "smiling", fr: "Un café, ça me fera du bien avec ce froid !" }
          ],
          next: "გაგრძელება" },

        { id: "demenagement", place: "appart", time: "matin", mood: "cozy",
          lines: [{ who: "catherine", fr: "Alors dites-moi, vous avez déménagé ici hier… tout s'est bien passé ?" }],
          choices: [
            { fr: "Oui. La banque a vendu ma maison, alors j'ai dû louer un appartement.",
              replies: [{ who: "catherine", fr: "Je comprends… La vie réserve parfois des surprises. En tout cas, bienvenue dans l'immeuble." }] },
            { fr: "Un peu fatigant, mais oui. J'avais besoin de changer d'air.",
              replies: [{ who: "catherine", fr: "Je comprends… La vie réserve parfois des surprises. En tout cas, bienvenue dans l'immeuble." }] }
          ] },

        { id: "q_longtemps", place: "appart", time: "matin", mood: "cozy",
          lines: [
            { who: "pauline", fr: "Vous habitez dans cet immeuble depuis longtemps ?" },
            { who: "catherine", mood: "smiling", fr: "Oh, ça fait presque vingt ans ! Je connais les murs, les escaliers… et presque tout le monde ici." }
          ],
          next: "გაგრძელება" },

        { id: "q_origine", place: "appart", time: "matin", mood: "cozy",
          lines: [{ who: "catherine", fr: "Et vous venez d'où exactement ? Vous avez l'air d'avoir l'habitude de bouger." }],
          choices: [
            { fr: "J'ai vécu un peu partout, surtout en ville.",
              replies: [{ who: "catherine", mood: "smiling", fr: "Un nouveau départ, c'est souvent bien quand on a besoin de souffler." }] },
            { fr: "Pas très loin d'ici, mais j'avais envie d'un nouveau départ.",
              replies: [{ who: "catherine", mood: "smiling", fr: "Un nouveau départ, c'est souvent bien quand on a besoin de souffler." }] }
          ] },

        { id: "q_quartier", place: "appart", time: "matin", mood: "cozy",
          lines: [
            { who: "pauline", fr: "Le quartier est calme d'habitude, ou il y a parfois du bruit ?" },
            { who: "catherine", fr: "En général, c'est plutôt tranquille… sauf le matin quand tout le monde est pressé, ou quand quelqu'un oublie la porte de l'entrée." }
          ],
          next: "გაგრძელება" },

        { id: "q_journee", place: "appart", time: "matin", mood: "cozy",
          lines: [{ who: "catherine", fr: "Bon, et à part ranger les cartons, vous avez prévu quoi aujourd'hui ?" }],
          choices: [
            { fr: "Ranger, faire des courses et prendre l'air.",
              replies: [{ who: "catherine", fr: "C'est très bien d'y aller doucement. Le rangement peut attendre une heure ou deux." }] },
            { fr: "Rien de précis, je vais y aller doucement.",
              replies: [{ who: "catherine", fr: "C'est très bien d'y aller doucement. Le rangement peut attendre une heure ou deux." }] }
          ] },

        { id: "au_revoir", place: "appart", time: "matin", mood: "happy",
          lines: [
            { who: "catherine", mood: "smiling", fr: "Bon alors, je vais te laisser. On se revoit demain matin chez moi pour un petit café si tu veux." },
            { who: "pauline", mood: "smiling", fr: "Oui, avec plaisir ! Juste, rappelez-moi votre nom, s'il vous plaît." },
            { who: "catherine", mood: "smiling", fr: "Catherine Robert. Tu peux me tutoyer, pas besoin d'être officielle comme ça…" }
          ],
          next: "გაგრძელება" },

        { id: "depart", place: "appart", time: "matin", mood: "cozy",
          narration: "კატრინი დამემშვიდობა. გასვლისას გამიღიმა და კარი გაიხურა. მე კი სასაუზმოდ გადავწყვიტე ქვემოთ კაფეში ჩასვლა, რომელიც გუშინ გადმობარგებისას შევნიშნე.",
          next: "გაგრძელება" },

        // a MAJOR choice: the screen splits in two (major: true; each choice can have its own picture "img")
        { id: "collision", place: "cafe", time: "matin", mood: "mystery", image: "img/mavie/cafe-collision.jpg", major: true,
          narration: "კაფეში შესვლისთანავე მოულოდნელად გოგონას დავეჯახე. დაახლოებით ჩემი ასაკის წითური გოგონა იყო. ფურცლები, რომლებიც ხელში ეჭირა, ძირს დაუცვივდა.",
          choices: [
            { fr: "Aider à ramasser les papiers", action: true, icon: "fa-hands", img: "img/mavie/cafe-collision.jpg", flag: "helped_chloe", consequence: true,
              replies: [
                { who: "chloe", mood: "angry", fr: "Je ne t'ai pas demandé de l'aide, la petite brune pas très grande ! Je vais les ramasser moi-même." },
                { who: "pauline", mood: "doubted", fr: "Pardon, je ne voulais pas… La prochaine fois, regarde devant toi." }
              ],
              after: "კაფის ძალიან მყუდრო კუთხეში მაგიდასთან დავჯექი და მიმტანს დაველოდე." },
            { fr: "Continuer mon chemin", action: true, icon: "fa-person-walking", img: "img/mavie/cafe.jpg", flag: "ignored_chloe", consequence: true, rel: { chloe: -1 },
              think: "C'est elle qui m'est rentrée dedans. Elle peut se débrouiller toute seule.",
              after: "კაფის ძალიან მყუდრო კუთხეში მაგიდასთან დავჯექი და მიმტანს დაველოდე." }
          ] },

        { id: "serveur", place: "cafe", time: "matin", mood: "happy", image: "img/mavie/cafe-commande.jpg",
          narration: "ცოტა ხანში მიმტანი ბიჭი ჩემს მაგიდასთან მოვიდა, ხელში პატარა ბლოკნოტი ეჭირა.",
          lines: [{ who: "thomas", mood: "smiling", fr: "Bonjour ! Je ne vous ai jamais vue ici… Vous êtes nouvelle dans le quartier ?" }],
          choices: [
            { fr: "Oui, je viens d'emménager juste au-dessus du café.",
              replies: [
                { who: "thomas", mood: "smiling", fr: "Ah, bienvenue alors ! Moi, c'est Thomas." },
                { who: "pauline", mood: "smiling", fr: "Enchantée, Thomas. Moi, c'est Pauline." },
                { who: "thomas", mood: "smiling", fr: "Enchanté, Pauline ! On se verra souvent, alors." }
              ] },
            { fr: "Oui, je suis arrivée hier. C'est mon premier matin ici.",
              replies: [
                { who: "thomas", mood: "smiling", fr: "Ah, bienvenue alors ! Moi, c'est Thomas." },
                { who: "pauline", mood: "smiling", fr: "Enchantée, Thomas. Moi, c'est Pauline." },
                { who: "thomas", mood: "smiling", fr: "Enchanté, Pauline ! On se verra souvent, alors." }
              ] }
          ] },

        { id: "commande", place: "cafe", time: "matin", mood: "happy", image: "img/mavie/cafe-commande.jpg",
          lines: [{ who: "thomas", fr: "Alors, qu'est-ce que je vous sers ?" }],
          choices: [
            { fr: "Un pain au chocolat et un café allongé, s'il vous plaît.",
              replies: [{ who: "thomas", mood: "smiling", fr: "Très bien ! Je vous apporte ça tout de suite." }] },
            { fr: "Je vais prendre un pain au chocolat et un café allongé, s'il vous plaît.",
              replies: [{ who: "thomas", mood: "smiling", fr: "Très bien ! Je vous apporte ça tout de suite." }] }
          ] },

        { id: "servi", place: "cafe", time: "matin", mood: "cozy", image: "img/mavie/cafe-commande.jpg",
          narration: "რამდენიმე წუთში თომამ შეკვეთა მომიტანა.",
          lines: [
            { who: "thomas", mood: "smiling", fr: "Et voilà : un pain au chocolat et un café allongé. Bon appétit !" },
            { who: "pauline", mood: "smiling", fr: "Merci beaucoup !" }
          ],
          next: "გაგრძელება" },

        // a quiet moment: no split screen. The choice opens a "reflection": the picture, cozy music,
        // short thoughts one by one in the middle of the screen (about 1 minute, or until ✕).
        { id: "pause", place: "cafe", time: "matin", mood: "cozy", image: "img/mavie/cafe-servi.jpg",
          narration: "თომამ გამიღიმა და დახლთან დაბრუნდა. ახლა ცოტა ხანი მხოლოდ ჩემია.",
          think: "Je lis un livre ou j'écoute de la musique ?",
          choices: [
            { fr: "Lire un livre", action: true, icon: "fa-book-open", flag: "read_book",
              reflect: { image: "img/mavie/cafe-lecture.jpg", music: "cozy", thoughts: [
                "Quel livre passionnant… je n'arrive plus à m'arrêter.",
                "Je n'aurais jamais imaginé que l'histoire se développe comme ça.",
                "Parfois, un livre arrive juste au moment où on en a besoin.",
                "L'odeur du café, le bruit des pages, une musique douce… c'est parfait.",
                "Ce chapitre, on dirait qu'il parle de moi.",
                "Ce pain au chocolat est exactement comme il doit être à Paris.",
                "Encore un chapitre… et après, je range mes cartons.",
                "Bon… les cartons peuvent encore attendre un peu."
              ] } },
            { fr: "Écouter de la musique", action: true, icon: "fa-headphones", flag: "listened_music",
              reflect: { image: "img/mavie/cafe-fenetre.jpg", music: "cozy", thoughts: [
                "Quel beau quartier…",
                "J'ai bien fait de choisir celui-ci plutôt qu'un autre.",
                "Il pleut… mais Paris est belle, même sous la pluie.",
                "Au loin, la tour Eiffel. Je n'arrive pas encore à croire que j'habite ici.",
                "Les gens se pressent sous leurs parapluies… moi, je ne suis pas pressée.",
                "Madame Robert est curieuse, mais je crois que ce sera une bonne voisine.",
                "Et cette fille rousse… je me demande qui elle est.",
                "Parfois, regarder par la fenêtre suffit pour être heureuse."
              ] } }
          ] },

        { id: "fin_livre", place: "cafe", time: "matin", mood: "cozy", image: "img/mavie/cafe-lecture.jpg", requires: "read_book",
          narration: "წიგნი დავხურე და ბოლო ყლუპი ყავა მოვსვი. ჩემი პირველი დილა პარიზის ამ პატარა კუთხეში ნამდვილად თბილი გამოდგა. ჩემი ახალი ცხოვრება დაიწყო.",
          next: "ეპიზოდის დასასრული" },
        { id: "fin_musique", place: "cafe", time: "matin", mood: "cozy", image: "img/mavie/cafe-fenetre.jpg", unless: "read_book", alt: true,
          narration: "ყურსასმენები მოვიხსენი და ბოლო ყლუპი ყავა მოვსვი. ჩემი პირველი დილა პარიზის ამ პატარა კუთხეში ნამდვილად თბილი გამოდგა. ჩემი ახალი ცხოვრება დაიწყო.",
          next: "ეპიზოდის დასასრული" }
    ];

    // ---------- DAY 2 ----------
    const DAY2 = [
        { id: "nuit", place: "appart", time: "nuit", mood: "mystery", image: "img/mavie/nuit-dort.jpg", music: "drama",
          narration: "გამთენიის 4 საათი იყო. ჩემს არეულ ბინაში მშვიდად მეძინა, როდესაც უცნაურმა ხმაურმა გამაღვიძა. თითქოს სადარბაზოში ვიღაც ჩუმად დაიპარებოდა.",
          think: ["Qui peut bien être dehors à cette heure-ci ?", "Je n'aime pas ça du tout…"],
          next: "გაგრძელება" },

        { id: "ecoute", place: "appart", time: "nuit", mood: "mystery", image: "img/mavie/nuit-porte.jpg",
          narration: "ავდექი და კარს ყური მივადე. არ ვცდებოდი. გარეთ ნამდვილად ვიღაც დადიოდა. თითქოს ბოლთას სცემდა ჩემი კარის წინ.",
          choices: [
            { fr: "Ouvrir la porte pour voir qui c'est", action: true, icon: "fa-door-open", flag: "opened_door",
              after: "ღრმად ჩავისუნთქე და კარი ნელა გავაღე…" },
            { fr: "Rester silencieuse et attendre", action: true, icon: "fa-ear-listen", flag: "waited_door",
              think: "Je vais aller chercher un couteau dans la cuisine… Je n'aime pas ça du tout." }
          ] },

        // only if she waited behind the door
        { id: "miaou", place: "appart", time: "nuit", mood: "mystery", image: "img/mavie/nuit-porte.jpg", requires: "waited_door",
          narration: "ამ ფიქრებში ვიყავი, როდესაც გარედან კატის კნავილი მომესმა.",
          think: "C'est un petit chat qui m'a fait aussi peur ?",
          next: "კარის გაღება" },

        { id: "chat", place: "escalier", time: "nuit", mood: "happy", image: "img/mavie/nuit-chat.jpg", box: "top", music: "stop",
          narration: "კარის მიღმა პატარა შავი კატა იჯდა — წითელი საყელოთი და პატარა ოქროსფერი ზარაკით. დიდი ყვითელი თვალებით მიყურებდა.",
          lines: [
            { who: "pauline", mood: "smiling", fr: "Oh… Mais qu'est-ce que tu fais là, toi ?" },
            { who: "pauline", mood: "doubted", fr: "Tu as un collier… Tu es perdu, mon petit ?" }
          ],
          next: "გაგრძელება" },

        { id: "fin2", place: "appart", time: "nuit", mood: "cozy", image: "img/mavie/nuit-chat-canape.jpg", flag: "cat_home",
          narration: "ალბათ ვიღაცის კატა იყო, რომელსაც გზა აებნა. ასეთ სიცივეში გარეთ ვერ დავტოვებდი, ამიტომ გადავწყვიტე, რომ სანამ მის პატრონს ვიპოვიდი, დროებით ჩემთან შემეფარებინა. კატა პირდაპირ ჩემს კალთაში მოკალათდა და კრუტუნი დაიწყო.",
          lines: [{ who: "pauline", mood: "smiling", fr: "Bon… Tu peux rester ici quelques jours. Juste le temps de trouver ta famille, d'accord ?" }],
          next: "გაგრძელება" },

        // ---------- the next morning ----------
        { id: "reveil2", place: "appart", time: "matin", mood: "cozy", image: "img/mavie/nuit-chat-canape.jpg",
          narration: "მეორე დილას თვალი რომ გავახილე, ფისო ჩემს გვერდით მოკალათებულიყო. ჩემს გაღვიძებასთან ერთად მანაც მაშინვე გაახილა თვალები.",
          think: "Regarde, il y a un numéro sur son collier… C'est sûrement le numéro de son propriétaire.",
          next: "გაგრძელება" },

        { id: "appel", place: "appart", time: "matin", mood: "happy", image: "img/mavie/appel.jpg",
          narration: "ნომერზე დავრეკე და ახალგაზრდა ქალბატონმა მიპასუხა. აღმოჩნდა, რომ ის ჩემს ზედა სართულზე ცხოვრობს. სახლში დავპატიჟე და სადაცაა მოვა.",
          think: "Je n'ai toujours pas eu le temps de ranger l'appartement… Tant pis, ce n'est pas grave.",
          next: "გაგრძელება" },

        { id: "surprise", place: "escalier", time: "matin", mood: "tense", image: "img/mavie/porte.jpg",
          narration: "კარზე კაკუნი გაისმა. კარის გაღებისას ის დავინახე, რასაც ყველაზე ნაკლებად ველოდი: წითური გოგონა, რომელსაც უბნის კაფეში შემთხვევით შევეჯახე… კი, ნამდვილად ის იყო. ისევ გაბრაზებული ჩანდა.",
          lines: [{ who: "chloe", mood: "angry", fr: "Toi ?!" }],
          next: "გაგრძელება" },

        // the consequences of the MAJOR choice of Day 1
        { id: "excuses", place: "escalier", time: "matin", mood: "tense", image: "img/mavie/porte.jpg", requires: "helped_chloe",
          callback: "გუშინ კაფეში მას ფურცლების აკრეფაში დახმარება შესთავაზე.",
          lines: [{ who: "chloe", mood: "doubted", fr: "Hé, écoute… pour hier, au café… je te dois des excuses. J'étais très énervée, j'ai eu une journée difficile et je t'ai mal parlé." }],
          choices: [
            { fr: "Ce n'est pas grave, je ne l'ai pas mal pris.", flag: "knows_chloe", rel: { chloe: 1 },
              replies: [
                { who: "chloe", mood: "smiling", fr: "Merci… Faisons connaissance. Moi, c'est Chloé. J'ai 21 ans." },
                { who: "pauline", mood: "smiling", fr: "Moi, c'est Pauline, j'ai 25 ans. J'ai trouvé ton chat cette nuit." }
              ] },
            { fr: "Oui, c'était vraiment très impoli.", flag: "knows_chloe",
              replies: [
                { who: "chloe", mood: "doubted", fr: "Tu as raison… Désolée. Faisons connaissance. Moi, c'est Chloé. J'ai 21 ans." },
                { who: "pauline", mood: "normal", fr: "Moi, c'est Pauline, j'ai 25 ans. J'ai trouvé ton chat cette nuit." }
              ] }
          ] },
        { id: "froid", place: "escalier", time: "matin", mood: "tense", image: "img/mavie/porte.jpg", unless: "helped_chloe", alt: true,
          callback: "გუშინ კაფეში მას არ დაეხმარე.",
          lines: [{ who: "chloe", mood: "angry", fr: "Ah… c'est toi. La fille du café qui ne m'a même pas aidée." }],
          choices: [
            { fr: "Désolée pour hier, je n'ai pas été très sympa.", flag: "knows_chloe", rel: { chloe: 1 },
              replies: [
                { who: "chloe", mood: "doubted", fr: "Bon… Moi aussi, j'étais énervée. On oublie ? Moi, c'est Chloé. J'ai 21 ans." },
                { who: "pauline", mood: "smiling", fr: "Moi, c'est Pauline, j'ai 25 ans. J'ai trouvé ton chat cette nuit." }
              ] },
            { fr: "C'est toi qui m'es rentrée dedans, je te rappelle.", flag: "knows_chloe",
              replies: [
                { who: "chloe", mood: "angry", fr: "Hmm… Bon. Moi, c'est Chloé. J'ai 21 ans." },
                { who: "pauline", mood: "normal", fr: "Moi, c'est Pauline, j'ai 25 ans. J'ai trouvé ton chat cette nuit." }
              ] }
          ] },

        { id: "retrouvailles", place: "escalier", time: "matin", mood: "happy", image: "img/mavie/porte.jpg", flag: "knows_chloe",
          narration: "მას თავისი კატის დანახვა ისე გაუხარდა, თითქოს უამრავი წელია არ ენახა. ჩაეხუტა და კოცნიდა. მე, რომელსაც შინაური ცხოველი არასდროს მყოლია, არც მიფიქრია, რომ კატის დანახვა ასე შეიძლებოდა გაგხარებოდა.",
          lines: [
            { who: "chloe", mood: "smiling", fr: "Merci beaucoup de l'avoir gardé chez toi et de m'avoir appelée !" },
            { who: "pauline", mood: "smiling", fr: "De rien. Si tu veux, on peut être amies. À 11 heures, on descend à notre café pour manger quelque chose ?" },
            { who: "chloe", mood: "smiling", fr: "D'accord ! Je vais me préparer et on y va." }
          ],
          next: "გაგრძელება" },

        { id: "oubli", place: "appart", time: "matin", mood: "tense", image: "img/mavie/appart.jpg",
          narration: "გამზადება დავიწყე, თუმცა მხოლოდ ახლაღა გამახსენდა, რომ გუშინ ქალბატონ კატრინსაც დავპირდი მასთან ყავის დალევას.",
          next: "გაგრძელება" },

        // MAJOR choice: the screen splits in two (dramatic music)
        { id: "dilemme", place: "appart", time: "matin", mood: "tense", image: "img/mavie/appel.jpg", major: true,
          think: "Comment ça a pu m'arriver ??? Catherine m'aime beaucoup et voulait boire un café avec moi… Mais Chloé se prépare aussi, parce que je lui ai promis… Qu'est-ce que je fais ? Quel rendez-vous est-ce que j'annule ?",
          choices: [
            { fr: "Appeler Catherine pour annuler", action: true, icon: "fa-phone", face: "catherine", img: "img/mavie/appel.jpg",
              flag: "cancel_catherine", consequence: true, rel: { catherine: -1 },
              after: "ტელეფონი ავიღე და კატრინის ნომერი ავკრიფე. გული ამიჩქარდა…" },
            { fr: "Appeler Chloé pour annuler", action: true, icon: "fa-phone", face: "chloe", img: "img/mavie/appel.jpg",
              flag: "cancel_chloe", consequence: true, rel: { chloe: -1 },
              after: "ტელეფონი ავიღე და ქლოეს ნომერი ავკრიფე — ის ხომ მისი კატის საყელოზე ეწერა. გული ამიჩქარდა…" }
          ] },

        // the phone call (5 sentences each)
        { id: "appel_chloe", place: "appart", time: "matin", mood: "tense", image: "img/mavie/telephone-canape.jpg", requires: "cancel_chloe",
          lines: [
            { who: "pauline", mood: "doubted", fr: "Allô, Chloé ? C'est Pauline." },
            { who: "chloe", mood: "smiling", fr: "Ah, Pauline ! Je suis presque prête. On se retrouve en bas ?" },
            { who: "pauline", mood: "doubted", fr: "Justement… Je suis vraiment désolée, mais je dois annuler pour ce matin." },
            { who: "chloe", mood: "doubted", fr: "Ah bon ? Pourquoi ? Il s'est passé quelque chose ?" },
            { who: "pauline", mood: "doubted", fr: "Hier, j'ai promis à Catherine, ma voisine, de prendre un café chez elle. J'avais complètement oublié." },
            { who: "chloe", mood: "doubted", fr: "Ah… Je vois. C'est dommage, je me faisais une joie de sortir." },
            { who: "pauline", mood: "normal", fr: "Je sais, je suis désolée. On peut y aller demain, si tu veux ?" },
            { who: "chloe", mood: "normal", fr: "Bon… D'accord. Une promesse, c'est une promesse." },
            { who: "pauline", mood: "smiling", fr: "Merci de comprendre, Chloé. C'est gentil." },
            { who: "chloe", mood: "normal", fr: "Pas de souci. Mais demain, tu ne m'oublies pas, hein ! À plus." }
          ],
          next: "გაგრძელება" },
        { id: "appel_catherine", place: "appart", time: "matin", mood: "tense", image: "img/mavie/telephone-canape.jpg", unless: "cancel_chloe", alt: true,
          lines: [
            { who: "pauline", mood: "doubted", fr: "Allô, Catherine ? C'est Pauline, ta voisine." },
            { who: "catherine", mood: "smiling", fr: "Ah, Pauline ! Tu arrives bientôt ? Le café est presque prêt !" },
            { who: "pauline", mood: "doubted", fr: "Justement… Je suis vraiment désolée, mais je ne peux pas venir ce matin." },
            { who: "catherine", mood: "doubted", fr: "Oh… Quel dommage. J'ai préparé un gâteau aux pommes exprès pour toi." },
            { who: "pauline", mood: "doubted", fr: "Oh non, je suis désolée… J'ai promis à Chloé, la voisine du dessus, d'aller au café avec elle." },
            { who: "catherine", mood: "doubted", fr: "Chloé ? La petite rousse avec le chat noir ?" },
            { who: "pauline", mood: "normal", fr: "Oui, c'est elle ! On peut prendre le café demain, si tu veux ?" },
            { who: "catherine", mood: "doubted", fr: "Bon… Je suis un peu déçue, je ne vais pas te mentir. Mais je comprends." },
            { who: "pauline", mood: "smiling", fr: "Merci, Catherine. Et garde-moi une part de gâteau !" },
            { who: "catherine", mood: "smiling", fr: "D'accord, ma petite. Amuse-toi bien. À demain !" }
          ],
          next: "გაგრძელება" },

        // end of the episode: happy music
        { id: "prete", place: "appart", time: "matin", mood: "happy", image: "img/mavie/prete.jpg", music: "cozy",
          think: ["Bon… Ce qui est fait est fait. Mieux vaut oublier et profiter de ma matinée avec {cancel_chloe:Catherine|Chloé}.",
                  "J'ai pris mon téléphone, mon sac… Je suis prête !"],
          next: "ეპიზოდის დასასრული" }
    ];

    function day2Journal(flags) {
        const p = [];
        p.push(`Cette nuit, vers **quatre heures du matin**, un bruit étrange m'a réveillée. Quelqu'un marchait dans **la cage d'escalier**, juste devant ma porte…`);
        p.push(flags.waited_door
            ? `Je suis restée **silencieuse** derrière la porte. J'avais tellement peur que j'ai pensé à prendre **un couteau** ! Puis j'ai entendu **un miaulement**…`
            : `J'ai pris mon courage à deux mains et **j'ai ouvert la porte**.`);
        p.push(`Derrière la porte, il y avait **un petit chat noir** avec **un collier rouge**. Je l'ai gardé chez moi pour la nuit.`);
        p.push(`Ce matin, j'ai appelé le numéro sur son collier. Sa propriétaire habite **juste au-dessus de chez moi**… et c'est **la fille rousse du café** ! Elle s'appelle **Chloé** et elle a 21 ans.` +
            (flags.helped_chloe ? ` Elle m'a même **présenté ses excuses** pour hier.` : ` Elle était encore un peu fâchée, mais on a fait connaissance.`));
        p.push(`Elle était tellement heureuse de retrouver son chat ! On devait aller **au café à 11 heures**… mais j'avais aussi promis **un café à Catherine** !`);
        if (flags.cancel_catherine) p.push(`J'ai appelé **Catherine** pour annuler. Elle avait préparé **un gâteau aux pommes** pour moi… Elle était un peu **déçue**, mais elle a compris. Ce matin, je vais **au café avec Chloé** !`);
        else if (flags.cancel_chloe) p.push(`J'ai appelé **Chloé** pour annuler. Elle était un peu **vexée**, mais elle a compris. On ira au café **demain**. Ce matin, je prends le café **chez Catherine** !`);
        return p.join("\n\n");
    }

    // ---------- EPISODE 3 — « Seize heures douze » (only if Pauline went to Catherine's: cancel_chloe) ----------
    // Music: joyeux (arrival) → tension (the third cup) → triste (clocks, Hélène, the photo) → tension (the confession) → horreur (the letter)
    // {the_coco:A|B} = A if she chose the tea + coconut cake, otherwise B (coffee + cherry cake)
    const DAY3 = [
        { id: "accueil", place: "catherine", time: "matin", mood: "happy", image: "img/mavie/catherine-porte.jpg", music: "joyeux", requires: "cancel_chloe",
          narration: "კატრინი ჩვენი სახლის ბოლო სართულზე, სხვენში ცხოვრობდა. დაკაკუნებაც ვერ მოვასწარი — კარი თავისით გაიღო, თითქოს კარს უკან ჩემს მოსვლას ელოდებოდა.",
          lines: [
            { who: "catherine", mood: "smiling", fr: "Pauline ! Entre, entre, ma petite. Fais comme chez toi." },
            { who: "pauline", mood: "smiling", fr: "Merci, Catherine. C'est très joli chez toi !" }
          ],
          next: "გაგრძელება" },

        { id: "gateau", place: "catherine", time: "matin", mood: "cozy", image: "img/mavie/catherine-salon.jpg", requires: "cancel_chloe",
          narration: "ბინაში ლავანდის სუნი იდგა. ყველგან ძველი ფოტოები, წიგნები და ხმელი ყვავილები იყო. კუთხეში ძველი გიტარა იდგა — მტვრით დაფარული, თითქოს წლებია, არავის შეხებია.",
          lines: [{ who: "catherine", mood: "smiling", fr: "Alors, qu'est-ce que je te sers ? Un café avec un gâteau aux cerises… ou un thé avec un gâteau à la noix de coco ?" }],
          choices: [
            { fr: "Un café et le gâteau aux cerises, avec plaisir !", flag: "cafe_cerise",
              replies: [{ who: "catherine", mood: "smiling", fr: "Excellent choix ! C'était le préféré d'Henri." }] },
            { fr: "Un thé et le gâteau à la noix de coco, s'il te plaît.", flag: "the_coco",
              replies: [{ who: "catherine", mood: "smiling", fr: "Excellent choix ! C'était le préféré d'Henri." }] }
          ] },

        { id: "trois_tasses", place: "catherine", time: "matin", mood: "mystery", image: "{the_coco:img/mavie/catherine-the.jpg|img/mavie/catherine-cafe.jpg}", music: "tension", requires: "cancel_chloe",
          narration: "კატრინმა მაგიდაზე სამი ფინჯანი დადგა: ერთი ჩემთვის, ერთი თავისთვის… და მესამე — ცარიელი სკამის წინ.",
          lines: [
            { who: "catherine", mood: "smiling", fr: "Henri, je te présente Pauline, notre nouvelle voisine. Elle habite en bas." },
            { who: "catherine", mood: "smiling", fr: "Dis bonjour à Henri, Pauline !" }
          ],
          think: "Henri ? Mais… il n'y a personne sur cette chaise.",
          choices: [
            { fr: "Enchantée, Henri.", rel: { catherine: 1 },
              replies: [
                { who: "catherine", mood: "smiling", fr: "Tu vois, Henri ? Je t'avais dit qu'elle était gentille." },
                { who: "catherine", mood: "doubted", fr: "… Il est mort il y a trois ans, tu sais. Mais je ne peux pas m'empêcher de lui servir son café." }
              ] },
            { fr: "Catherine… qui est Henri ?",
              replies: [
                { who: "catherine", mood: "doubted", fr: "Henri, c'est mon mari. Enfin… c'était mon mari. Il est mort il y a trois ans." },
                { who: "pauline", mood: "doubted", fr: "Oh… Je suis désolée." }
              ] }
          ] },

        { id: "horloge", place: "catherine", time: "matin", mood: "mystery", image: "img/mavie/horloge.jpg", music: "triste", requires: "cancel_chloe",
          narration: "კედელზე დიდი, ძველი საათი ეკიდა. მისი ისრები 16:12-ზე იყო გაჩერებული. მერე შევამჩნიე, რომ ოთახში ყველა საათი ზუსტად ერთსა და იმავე დროს აჩვენებდა.",
          lines: [
            { who: "pauline", mood: "doubted", fr: "Catherine… toutes tes horloges sont arrêtées ?" },
            { who: "catherine", mood: "normal", fr: "Chez moi, il est toujours seize heures douze." },
            { who: "catherine", mood: "crying", fr: "C'est l'heure où Henri est mort. Dans mes bras…" }
          ],
          choices: [
            { fr: "Tu veux que je les remette à l'heure ?", flag: "horloges_proposees",
              replies: [{ who: "catherine", mood: "angry", fr: "Non ! … Non, pardon, ma petite. Pas encore. Je ne suis pas prête." }] },
            { fr: "C'est très beau, en fait. Une façon de le garder près de toi.", rel: { catherine: 1 },
              replies: [{ who: "catherine", mood: "smiling", fr: "Tu comprends, toi. D'habitude, personne ne comprend." }] }
          ] },

        { id: "helene", place: "catherine", time: "matin", mood: "cozy", image: "img/mavie/photo-helene.jpg", requires: "cancel_chloe", meet: ["helene"],
          narration: "კატრინმა ძველი ფოტო აიღო და დიდხანს უყურებდა. ფოტოზე მოკლეთმიანი, მომღიმარი ქალი იყო, ყვითელი შარფით. მერე ჩემკენ მოტრიალდა და ისე გამიღიმა, თითქოს სხვას ხედავდა.",
          lines: [{ who: "catherine", mood: "smiling", fr: "Tu reprends un peu de gâteau, Hélène ?" }],
          think: "Hélène ? Elle m'a appelée Hélène…",
          choices: [
            { fr: "C'est moi, Pauline. Qui est Hélène ?", flag: "corrige_helene",
              replies: [
                { who: "catherine", mood: "doubted", fr: "Pauline… oui, bien sûr. Pardon, ma petite." },
                { who: "catherine", mood: "crying", fr: "Hélène, c'est ma fille. Elle ne vient plus me voir depuis l'enterrement." }
              ] },
            { fr: "Oui… merci, maman.", flag: "joue_helene", rel: { catherine: 1 },
              replies: [
                { who: "catherine", mood: "crying", fr: "Hélène… Je ne t'en veux pas d'être partie, tu sais. Je voulais juste te le dire…" },
                { who: "catherine", mood: "doubted", fr: "… Oh. Pauline. Pardon, je me suis trompée. Hélène, c'est ma fille. Elle ne vient plus me voir depuis l'enterrement." }
              ] }
          ] },

        { id: "photo", place: "catherine", time: "matin", mood: "cozy", image: "img/mavie/photo-appart.jpg", requires: "cancel_chloe",
          narration: "მერე კატრინმა კიდევ ერთი ფოტო მომაწოდა. ბუხარი, ოქროსჩარჩოიანი სარკე, დიდი ფანჯარა ეიფელის კოშკით… რაღაც ძალიან ნაცნობი იყო.",
          lines: [
            { who: "pauline", mood: "doubted", fr: "Mais… c'est mon appartement !" },
            { who: "catherine", mood: "smiling", fr: "C'était le nôtre. Henri et moi, on y a vécu vingt ans." },
            { who: "catherine", mood: "crying", fr: "Quand il est mort, là, dans notre salon… je n'ai pas pu rester. Alors je suis montée ici, sous le toit." },
            { who: "catherine", mood: "doubted", fr: "Tu as mis ton canapé exactement là où était le sien…" }
          ],
          choices: [
            { fr: "Tu veux venir le voir de temps en temps ?", flag: "invite_appart", rel: { catherine: 1 },
              replies: [{ who: "catherine", mood: "smiling", fr: "Tu ferais ça pour une vieille folle comme moi ? Merci, ma petite." }] },
            { fr: "Je suis désolée… je ne savais pas.",
              replies: [{ who: "catherine", mood: "normal", fr: "Comment tu aurais pu savoir ? Personne ne te l'a dit." }] }
          ] },

        { id: "aveu", place: "catherine", time: "matin", mood: "cozy", image: "{the_coco:img/mavie/catherine-the.jpg|img/mavie/catherine-cafe.jpg}", music: "triste", requires: "cancel_chloe",
          narration: "კატრინი უცებ გაჩუმდა. ფინჯანი მაგიდაზე დადგა და დიდხანს უყურებდა ცარიელ სკამს.",
          lines: [
            { who: "catherine", mood: "doubted", fr: "Pauline, je dois t'avouer quelque chose. Hier matin, je ne suis pas venue chez toi seulement pour dire bonjour." },
            { who: "pauline", mood: "doubted", fr: "Ah bon ? Pourquoi, alors ?" },
            { who: "catherine", mood: "crying", fr: "Depuis longtemps, je ne sens plus sa présence. Je sens qu'il n'est plus à côté de moi. Comme s'il m'avait abandonnée." },
            { who: "catherine", mood: "crying", fr: "Non… Il ne m'aurait jamais abandonnée. Il m'aimait plus que sa vie." },
            { who: "catherine", mood: "crying", fr: "Je pensais que si j'entrais dans notre ancien appartement, il serait encore là. Que je sentirais encore sa présence. Mais je me suis trompée." },
            { who: "catherine", mood: "crying", fr: "Cet appartement est vide. Henri n'est plus là…" }
          ],
          think: "Pauvre Catherine… Elle l'aime toujours autant.",
          next: "გაგრძელება" },

        { id: "lettres", place: "catherine", time: "matin", mood: "mystery", image: "img/mavie/catherine-salon.jpg", music: "tension", requires: "cancel_chloe",
          narration: "კატრინმა ცრემლები მოიწმინდა. მერე კომოდიდან ძველი ხის ყუთი გამოიღო. შიგ ასობით წერილი ეწყო — ყველა ერთი და იგივე ხელწერით.",
          lines: [
            { who: "catherine", mood: "doubted", fr: "Et pourtant… il m'écrit, Pauline." },
            { who: "catherine", mood: "normal", fr: "Chaque semaine, je trouve une lettre d'Henri dans notre ancienne boîte aux lettres, en bas. Depuis trois ans." },
            { who: "pauline", mood: "doubted", fr: "Mais… c'est impossible. Henri est mort." }
          ],
          choices: [
            { fr: "Je peux en lire une ?",
              replies: [{ who: "catherine", mood: "normal", fr: "Tiens. Celle-ci est arrivée ce matin. Lis-la à voix haute, mes yeux sont fatigués." }] },
            { fr: "Qui pourrait faire une chose pareille ?",
              replies: [{ who: "catherine", mood: "doubted", fr: "Personne, ma petite. C'est lui. Lis celle-ci, elle est arrivée ce matin." }] }
          ] },

        { id: "la_lettre", place: "catherine", time: "matin", mood: "mystery", image: "img/mavie/horloge.jpg", music: "horreur", requires: "cancel_chloe",
          narration: "კანკალით გავშალე ფურცელი. ხელწერა ძველებური იყო, მელანი კი — ჯერ კიდევ ახალი.",
          lines: [
            { who: "pauline", mood: "doubted", fr: "Ma Catherine, ne sois pas triste. Je suis toujours là, près de toi." },
            { who: "pauline", mood: "doubted", fr: "Et dis bonjour à notre nouvelle voisine. Elle a un joli prénom. — H." }
          ],
          think: "La nouvelle voisine… C'est moi !",
          next: "გაგრძელება" },

        { id: "choc", place: "catherine", time: "matin", mood: "mystery", image: "img/mavie/photo-appart.jpg", requires: "cancel_chloe", flag: "lettres_henri",
          narration: "კატრინს სახე გაუფითრდა. ჩემს ხელს ჩაეჭიდა — მისი თითები ყინულივით ცივი იყო.",
          lines: [
            { who: "catherine", mood: "crying", fr: "Pauline… c'est son écriture. C'est l'écriture d'Henri." },
            { who: "catherine", mood: "doubted", fr: "« Un joli prénom »… C'est exactement ce que je t'ai dit, le jour où on s'est rencontrées." }
          ],
          think: ["Comment Henri peut-il savoir que je suis là ? J'ai emménagé il y a deux jours…", "… et il est mort il y a trois ans."] },

        // ---------- EPISODE 3, the other path: Pauline cancelled Catherine and goes to the café with Chloé ----------
        // Music: joyeux (café) → tension (the fever) → cozy (the bistro) → the song (karaoke)
        { id: "c_sortie", place: "cafe", time: "matin", mood: "happy", image: "img/mavie/cafe-entree-chloe.jpg", music: "joyeux", requires: "cancel_catherine",
          narration: "ქლოე სადარბაზოში მელოდებოდა — მწვანე ქურთუკით, მხარზე ჩანთით, ხელში კი ძველი, დაჭმუჭნილი საქაღალდე ეჭირა. კაფემდე სულ რამდენიმე ნაბიჯი იყო.",
          lines: [
            { who: "chloe", mood: "smiling", fr: "Prête ? J'ai une faim de loup !" },
            { who: "pauline", mood: "smiling", fr: "Moi aussi. Et je te préviens : ici, le pain au chocolat est incroyable." },
            { who: "chloe", mood: "smiling", fr: "Je sais. Je viens ici depuis toujours, en fait." }
          ],
          think: "Depuis toujours ? Qu'est-ce qu'elle veut dire ?",
          next: "გაგრძელება" },

        { id: "c_frere", place: "cafe", time: "matin", mood: "happy", image: "img/mavie/cafe-chloe-table.jpg", requires: "cancel_catherine",
          narration: "ფანჯარასთან, ჩემს საყვარელ კუთხეში დავსხედით. თომა მაშინვე მოგვიახლოვდა. ქლოე რომ დაინახა, ისე გაიღიმა, თითქოს მთელი ცხოვრებაა, იცნობდა.",
          lines: [
            { who: "thomas", mood: "smiling", fr: "Tiens, tiens… Pauline ! Et… ma petite sœur !" },
            { who: "pauline", mood: "doubted", fr: "Ta… sœur ?" },
            { who: "chloe", mood: "smiling", fr: "Eh oui. Thomas Bernard, Chloé Bernard. Ce café, c'est un peu notre deuxième maison." },
            { who: "thomas", mood: "normal", fr: "Bon, mesdemoiselles, qu'est-ce que je vous sers ?" }
          ],
          choices: [
            { fr: "Un café crème et un croissant, s'il te plaît.", flag: "c_creme",
              replies: [
                { who: "thomas", mood: "smiling", fr: "C'est parti ! Et pour toi, Chloé, comme d'habitude ?" },
                { who: "chloe", mood: "doubted", fr: "Comme d'habitude. Un thé au miel… J'ai un peu mal à la gorge." }
              ] },
            { fr: "Un chocolat chaud et un pain au chocolat, s'il te plaît.", flag: "c_chocolat",
              replies: [
                { who: "thomas", mood: "smiling", fr: "Très bon choix ! Et pour toi, Chloé, comme d'habitude ?" },
                { who: "chloe", mood: "doubted", fr: "Comme d'habitude. Un thé au miel… J'ai un peu mal à la gorge." }
              ] }
          ] },

        { id: "c_papiers", place: "cafe", time: "matin", mood: "cozy", image: "img/mavie/cafe-chloe-table.jpg", requires: "cancel_catherine",
          narration: "ქლოემ საქაღალდე მაგიდაზე დადო. შიგნიდან ფურცლები გადმოცურდა — იგივე ფურცლები, რომლებიც პირველ დღეს, ჩვენი შეჯახებისას დაეცა. ყველგან ნოტები, გადახაზული სიტყვები და ხელით ნაწერი ტექსტები იყო.",
          lines: [
            { who: "pauline", mood: "doubted", fr: "Ce sont les papiers de l'autre jour ?" },
            { who: "chloe", mood: "smiling", fr: "Oui… Ce sont mes chansons. J'écris les paroles et je compose la musique." },
            { who: "pauline", mood: "smiling", fr: "Tu es chanteuse ?!" },
            { who: "chloe", mood: "smiling", fr: "Oui ! Je chante ici, au café, tous les vendredis soir. Tu vois l'autre coin, là-bas ? Il y a une petite scène, avec un piano." },
            { who: "chloe", mood: "doubted", fr: "Ce soir, je dois présenter une nouvelle chanson. C'est pour ça que j'étais si nerveuse quand on s'est rentrées dedans. Désolée encore." }
          ],
          choices: [
            { fr: "C'est génial ! Je peux venir t'écouter ce soir ?", rel: { chloe: 1 },
              replies: [{ who: "chloe", mood: "smiling", fr: "C'est vrai ? Ça me ferait vraiment plaisir. Je me sentirai moins seule." }] },
            { fr: "Tu n'as pas peur de chanter devant tout le monde ?",
              replies: [{ who: "chloe", mood: "doubted", fr: "Si, à chaque fois ! Même après deux ans. Mais dès que la musique commence, j'oublie tout." }] }
          ] },

        { id: "c_a_trois", place: "cafe", time: "matin", mood: "happy", image: "img/mavie/cafe-chloe-table.jpg", requires: "cancel_catherine",
          narration: "თომამ სასმელები მოგვიტანა და, სანამ კაფე ჯერ კიდევ ცარიელი იყო, ჩვენთან ერთი წუთით ჩამოჯდა.",
          lines: [
            { who: "thomas", mood: "smiling", fr: "Et voilà ! {c_chocolat:Un chocolat chaud|Un café crème} pour Pauline… et un thé au miel pour la future star." },
            { who: "chloe", mood: "doubted", fr: "Arrête, Thomas…" },
            { who: "thomas", mood: "smiling", fr: "Je suis sérieux. Le vendredi soir, les gens viennent ici exprès pour l'écouter. Elle a une voix incroyable, tu sais." },
            { who: "thomas", mood: "normal", fr: "Et toi, Pauline ? Qu'est-ce qui t'amène à Paris ?" }
          ],
          choices: [
            { fr: "J'avais besoin d'une nouvelle vie. Ici, tout recommence.",
              replies: [
                { who: "chloe", mood: "smiling", fr: "Une nouvelle vie à Paris… C'est courageux." },
                { who: "thomas", mood: "smiling", fr: "Et tu as bien choisi ton quartier. Et ton café, surtout !" }
              ] },
            { fr: "Je ne sais pas encore… Je découvre la ville, et on verra !",
              replies: [
                { who: "chloe", mood: "smiling", fr: "C'est la meilleure façon de découvrir Paris : sans plan." },
                { who: "thomas", mood: "smiling", fr: "Et sans oublier de passer ici tous les matins, bien sûr !" }
              ] }
          ] },

        { id: "c_secret", place: "cafe", time: "matin", mood: "cozy", image: "img/mavie/cafe-chloe-table.jpg", requires: "cancel_catherine",
          lines: [
            { who: "chloe", mood: "normal", fr: "Et toi, Pauline… tu chantes ?" },
            { who: "thomas", mood: "smiling", fr: "Ah ! Bonne question. Tu as une tête de chanteuse." }
          ],
          think: "Je n'ai jamais dit à personne que je chante…",
          choices: [
            { fr: "Un peu… mais seulement toute seule, chez moi.", flag: "c_chante_seule",
              replies: [{ who: "chloe", mood: "smiling", fr: "Comme moi au début ! Tout le monde commence comme ça." }] },
            { fr: "Oui… mais je suis beaucoup trop timide pour chanter devant les gens.", flag: "c_timide",
              replies: [{ who: "chloe", mood: "smiling", fr: "La timidité, ça se travaille. Moi aussi, je tremble comme une feuille." }] }
          ] },

        { id: "c_fievre", place: "cafe", time: "matin", mood: "tense", image: "img/mavie/cafe-chloe-table.jpg", music: "tension", requires: "cancel_catherine",
          narration: "ქლოემ უცებ ხველა დაიწყო. ჩაის ფინჯანი ორივე ხელით მოიჭირა. შუბლზე ხელი რომ შევახე, ცხელი იყო.",
          lines: [
            { who: "pauline", mood: "doubted", fr: "Chloé… mais tu as de la fièvre !" },
            { who: "chloe", mood: "doubted", fr: "Un peu… Cette nuit, j'ai cherché mon chat dehors, dans le froid, pendant des heures." },
            { who: "thomas", mood: "angry", fr: "Je te l'avais dit ! Tu ne peux pas chanter ce soir dans cet état." },
            { who: "chloe", mood: "crying", fr: "Mais les gens viennent pour moi ! Je n'ai jamais annulé un seul vendredi en deux ans…" }
          ],
          think: "La pauvre… Elle attend ce moment depuis si longtemps.",
          next: "გაგრძელება" },

        { id: "c_proposition", place: "cafe", time: "matin", mood: "tense", image: "img/mavie/cafe-chloe-table.jpg", requires: "cancel_catherine",
          narration: "ქლოე რამდენიმე წამს ჩუმად იჯდა. მერე თავი ასწია და თვალები აუციმციმდა — თითქოს ახლახან გენიალური აზრი მოუვიდა.",
          lines: [
            { who: "chloe", mood: "smiling", fr: "Pauline… Et si tu chantais à ma place ?" },
            { who: "pauline", mood: "doubted", fr: "Quoi ?! Moi ? Devant des inconnus ?" },
            { who: "chloe", mood: "smiling", fr: "Juste pour ce soir ! Une seule chanson. Les gens seront contents, et moi, je pourrai me reposer." },
            { who: "thomas", mood: "smiling", fr: "Elle n'a pas tort… Et puis, je serai au premier rang pour t'applaudir." }
          ],
          think: "Mon cœur bat à cent à l'heure…",
          next: "გაგრძელება" },

        { id: "c_scene", place: "cafe", time: "soir", mood: "tense", image: "img/mavie/bistro-scene.jpg", music: "cozy", requires: "cancel_catherine", major: true,
          narration: "საღამოს კაფე ხალხით გაივსო. კაფის მეორე კუთხეში, პატარა სცენაზე, პიანისტი და დრამერი ემზადებოდნენ, მიკროფონი კი ცარიელ სცენაზე ელოდა… თომამ ხმამაღლა გამოაცხადა: « Mesdames et messieurs, ce soir… notre chanteuse du vendredi ! »",
          lines: [{ who: "chloe", mood: "doubted", fr: "Alors, Pauline ? C'est toi ou c'est moi ?" }],
          choices: [
            { fr: "Je chante à sa place", action: true, icon: "fa-microphone", img: "img/mavie/chant-pauline.jpg", flag: "pauline_chante", consequence: true,
              replies: [
                { who: "chloe", mood: "smiling", fr: "Merci, merci, merci ! Tu es la meilleure !" },
                { who: "thomas", mood: "smiling", fr: "Respire, souris… et oublie tout le monde. Tu vas être géniale." }
              ] },
            { fr: "Laisser Chloé chanter", action: true, icon: "fa-heart", img: "img/mavie/chant-chloe.jpg", flag: "chloe_chante", consequence: true,
              replies: [
                { who: "chloe", mood: "doubted", fr: "D'accord… Je vais essayer, même avec ma gorge. Croise les doigts pour moi !" },
                { who: "thomas", mood: "smiling", fr: "Vas-y, petite sœur. On est là." }
              ] }
          ] },

        // the song: the picture, the music and the words on the screen (karaoke). ✕ ends it early.
        { id: "c_chant_chloe", place: "cafe", time: "soir", mood: "happy", image: "img/mavie/chant-chloe.jpg", requires: "chloe_chante",
          narration: "ქლოე სცენაზე ავიდა. სინათლე ჩაქრა, მხოლოდ ერთი პროჟექტორი ანათებდა. პიანისტმა პირველი ნოტები დაუკრა…",
          song: { audio: "audio/mavie/chanson-chloe.mp3", lyrics: "audio/mavie/paroles-chloe.txt", singer: "Chloé", who: "chloe" },
          next: "🎤 მოსმენა" },
        { id: "c_chant_pauline", place: "cafe", time: "soir", mood: "happy", image: "img/mavie/chant-pauline.jpg", requires: "pauline_chante", alt: true,
          narration: "სცენაზე ავედი. ფეხები მიკანკალებდა. პროჟექტორის შუქი თვალებში მეცემოდა… ღრმად ჩავისუნთქე, თვალები დავხუჭე და პიანისტს თავი დავუქნიე.",
          song: { audio: "audio/mavie/chanson-chloe.mp3", lyrics: "audio/mavie/paroles-chloe.txt", singer: "Pauline", who: "pauline" },
          next: "🎤 სიმღერა" }
    ];


    // ---------- EPISODE 4 « Les toits de Paris » (both paths of Episode 3 meet here) ----------
    // Music: pluie (rainy morning) → joyeux (the café, the walk) → reve (the rooftop) → mystere (the message, the shadow)
    //        → MAJOR choice (split) → poursuite (following the shadow) / mystere + horreur (Thomas and the envelope)
    const DAY4 = [
        { id: "d4_reveil", place: "appart", time: "matin", mood: "cozy", image: "img/mavie/reveil-pluie.jpg", music: "pluie",
          narration: "წვიმის ხმამ გამაღვიძა. წუხელ დივანზე ჩამძინებოდა, პლედში გახვეულს. დილის შვიდი საათი იყო და ოთახში ისეთი სიცივე იდგა, რომ ცხვირის წვერი მეყინებოდა. ფანჯრის მინაზე წვეთები ნელა ჩამორბოდა… მე კი ვიწექი და ვუსმენდი. მიყვარს წვიმა. პარიზს კი წვიმა განსაკუთრებით უხდება.",
          think: ["J'adore ce bruit… Paris sous la pluie, c'est encore plus beau.", "Allez, debout ! Il me faut quelque chose de chaud."],
          choices: [
            { fr: "Un café bien fort.", flag: "d4_cafe" },
            { fr: "Un lait chaud au miel et à la cannelle.", flag: "d4_lait" }
          ] },

        { id: "d4_cuisine_cafe", place: "appart", time: "matin", mood: "cozy", image: "img/mavie/cuisine-cafetiere.jpg", requires: "d4_cafe",
          narration: "წყალი ავადუღე, ფრანგულ პრესში ყავა ჩავყარე და ნელა დავასხი. მთელი სამზარეულო ყავის სურნელით გაივსო, ფანჯრის მიღმა კი წვიმა ისევ ჩუმად ცეკვავდა სახურავებზე.",
          think: "Rien de mieux qu'un bon café quand il pleut…",
          next: "გაგრძელება" },
        { id: "d4_cuisine_lait", place: "appart", time: "matin", mood: "cozy", image: "img/mavie/cuisine-lait.jpg", unless: "d4_cafe", alt: true,
          narration: "რძე პატარა ქვაბში გავაცხელე, დიდ ფინჯანში ჩავასხი, ერთი კოვზი თაფლი და ცოტა დარიჩინი დავამატე. ბავშვობის სუნი დადგა, ფანჯრის მიღმა კი წვიმა ისევ ჩუმად ცეკვავდა სახურავებზე.",
          think: "Comme quand j'étais petite… Maman me faisait ça les jours de pluie.",
          next: "გაგრძელება" },

        // Chloé's message: she was with Pauline at the café (Episode 3) …
        { id: "d4_sms", place: "appart", time: "matin", mood: "happy", image: "img/mavie/telephone-canape.jpg", requires: "cancel_catherine",
          narration: "ფინჯნით ხელში დივანზე მოვკალათდი, როცა ტელეფონმა გაიწკრიალა. ქლოე იყო.",
          lines: [{ who: "chloe", mood: "smiling", fr: "Coucou ! Ma gorge va beaucoup mieux. On se retrouve devant le café à seize heures ? Et ce soir… je veux te montrer mon endroit secret." }],
          choices: [
            { fr: "Un endroit secret ? D'accord, je viens !", rel: { chloe: 1 },
              replies: [{ who: "chloe", mood: "smiling", fr: "Tu verras ! Prends un pull bien chaud." }] },
            { fr: "Seize heures, parfait. Tu es sûre que tu es guérie ?",
              replies: [{ who: "chloe", mood: "smiling", fr: "Presque ! Ne t'inquiète pas, maman Pauline. Et prends un pull bien chaud." }] }
          ] },
        // … or she was cancelled by Pauline (who went to Catherine's)
        { id: "d4_sms_c", place: "appart", time: "matin", mood: "happy", image: "img/mavie/telephone-canape.jpg", unless: "cancel_catherine",
          narration: "ფინჯნით ხელში დივანზე მოვკალათდი, როცა ტელეფონმა გაიწკრიალა. ქლოე იყო.",
          lines: [{ who: "chloe", mood: "doubted", fr: "Bon… La dernière fois, tu m'as posé un lapin. Mais je te donne une deuxième chance : seize heures, devant le café d'en bas. Et ce soir, je veux te montrer mon endroit secret. Cette fois, tu ne m'annules pas, hein !" }],
          choices: [
            { fr: "Promis, cette fois je viens. Pardon pour l'autre jour.", rel: { chloe: 1 },
              replies: [{ who: "chloe", mood: "smiling", fr: "Hmm… Je te pardonne. Mais tu me dois un café ! Et prends un pull bien chaud." }] },
            { fr: "J'avais une bonne raison, tu sais…",
              replies: [{ who: "chloe", mood: "normal", fr: "Tu me raconteras. Seize heures ! Et prends un pull bien chaud." }] }
          ] },

        // the meeting in front of the café (no café scene: they go for a walk)
        { id: "d4_rdv", place: "cafe", time: "soir", mood: "happy", image: "img/mavie/cafe-rdv.jpg", music: "joyeux", requires: "cancel_catherine",
          narration: "ოთხი საათისთვის წვიმა შეწყდა. ქლოე უკვე კაფის კართან მელოდებოდა — მწვანე ქურთუკით და ჩანთით მხარზე. თომამ ვიტრინის მიღმიდან ხელი დაგვიქნია.",
          lines: [
            { who: "chloe", mood: "smiling", fr: "Te voilà ! Tu sais que tout le café parle encore de vendredi ?" },
            { who: "chloe", mood: "smiling", fr: "{pauline_chante:Tout le monde me demande : “Elle revient quand, la nouvelle chanteuse ?”|Grâce à toi, je suis allée jusqu'au bout. Je t'ai vue, au premier rang.}" },
            { who: "pauline", mood: "smiling", fr: "{pauline_chante:Arrête, je tremble encore rien que d'y penser !|Tu étais incroyable, même avec ta fièvre.}" },
            { who: "chloe", mood: "smiling", fr: "Bon ! Aujourd'hui, pas de café. Il ne pleut plus : on va se promener. Paris après la pluie, c'est le meilleur moment." }
          ],
          next: "გაგრძელება" },
        { id: "d4_rdv_c", place: "cafe", time: "soir", mood: "happy", image: "img/mavie/cafe-rdv.jpg", music: "joyeux", unless: "cancel_catherine", flag: "d4_pardon",
          narration: "ოთხი საათისთვის წვიმა შეწყდა. ქლოე უკვე კაფის კართან მელოდებოდა — მწვანე ქურთუკით და ჩანთით მხარზე. თომამ ვიტრინის მიღმიდან ხელი დაგვიქნია.",
          lines: [
            { who: "chloe", mood: "doubted", fr: "Tiens, tiens… Tu es venue, finalement." },
            { who: "pauline", mood: "smiling", fr: "Je te l'avais promis !" },
            { who: "chloe", mood: "smiling", fr: "Bon, tu es pardonnée. Tu vois le serveur, derrière la vitre ? Thomas ?" },
            { who: "pauline", mood: "normal", fr: "Oui, je le connais. Il est très gentil." },
            { who: "chloe", mood: "smiling", fr: "C'est mon grand frère !" },
            { who: "pauline", mood: "doubted", fr: "Thomas est ton frère ?!" },
            { who: "chloe", mood: "smiling", fr: "Et ce n'est pas tout. Tous les vendredis soir, je chante ici, sur la petite scène au fond du café. Les papiers que j'ai fait tomber le premier jour… c'étaient mes chansons." },
            { who: "pauline", mood: "smiling", fr: "Tu es chanteuse ! Je comprends mieux, maintenant." },
            { who: "chloe", mood: "smiling", fr: "Allez, viens. Il ne pleut plus : on va se promener. Paris après la pluie, c'est le meilleur moment." }
          ],
          next: "გაგრძელება" },

        { id: "d4_balade", place: "rue", time: "soir", mood: "happy", image: "img/mavie/balade-soir.jpg",
          narration: "საათობით ვიარეთ. სველი ქვაფენილი ფარნების შუქზე ბრწყინავდა, ტერასებზე ხალხი ისევ ისხდა და ცხელ ღვინოს სვამდა. დაბინდდა და ეიფელის კოშკი აინთო.",
          lines: [{ who: "chloe", mood: "smiling", fr: "Tu sais ce que j'aime le plus à Paris ? Quand il vient de pleuvoir. Tout brille. On dirait que la ville vient de se laver le visage." }],
          choices: [
            { fr: "Moi aussi, j'adore la pluie. Je peux l'écouter pendant des heures.", rel: { chloe: 1 },
              replies: [{ who: "chloe", mood: "smiling", fr: "Enfin quelqu'un de normal ! Thomas, lui, déteste la pluie." }] },
            { fr: "Moi, je préfère le soleil… mais ce soir, c'est vrai, c'est magique.",
              replies: [{ who: "chloe", mood: "smiling", fr: "Attends de voir la suite. Le meilleur, c'est pour la fin." }] }
          ] },

        { id: "d4_fatigue", place: "rue", time: "nuit", mood: "cozy", image: "img/mavie/balade-soir.jpg",
          narration: "ღამის ცხრა საათი იყო, როცა სახლს მივუახლოვდით. ფეხები აღარ გვემორჩილებოდა, მე კი მხოლოდ ჩემს დივანზე და თბილ პლედზე ვფიქრობდი.",
          lines: [
            { who: "pauline", mood: "doubted", fr: "Je ne sens plus mes pieds… Je crois que je vais dormir tout de suite." },
            { who: "chloe", mood: "smiling", fr: "Pas encore ! Tu as oublié ? Mon endroit secret." },
            { who: "pauline", mood: "doubted", fr: "Il est où, ton endroit secret ?" },
            { who: "chloe", mood: "smiling", fr: "Juste au-dessus de nos têtes. Sur le toit de notre immeuble ! C'est là que je vais quand j'ai besoin de respirer." }
          ],
          think: "Sur le toit ? La nuit ? Elle est un peu folle, cette fille…",
          next: "ავყვეთ ზემოთ" },

        { id: "d4_toit", place: "toit", time: "nuit", mood: "cozy", image: "img/mavie/toit-rires.jpg", music: "reve",
          narration: "ბოლო სართულამდე ფეხაკრეფით ავედით და კატრინის კარს ჩუმად ჩავუარეთ. ქლოემ პატარა რკინის კარი გააღო… და პარიზი ჩემს ფეხებთან გადაიშალა. ბუხრის მილზე ნათურების გირლიანდა ეკიდა, ძირს ბალიშები და პლედი ეწყო. შორს ეიფელის კოშკი ბრწყინავდა.",
          lines: [
            { who: "pauline", mood: "smiling", fr: "Oh là là… Chloé, c'est magnifique !" },
            { who: "chloe", mood: "smiling", fr: "Voilà ! Thomas et moi, on a accroché ces lumières il y a des années. Les voisins ne montent jamais ici." },
            { who: "pauline", mood: "smiling", fr: "Tu viens souvent ?" },
            { who: "chloe", mood: "smiling", fr: "Presque tous les soirs. C'est ici que j'écris mes chansons." }
          ],
          next: "გაგრძელება" },

        { id: "d4_whisky", place: "toit", time: "nuit", mood: "cozy", image: "img/mavie/toit-whisky.jpg",
          narration: "პლედზე ჩამოვსხედით. ქლოემ ჩანთაში ხელი ჩაყო და პატარა ბოთლი ამოიღო — ვისკი.",
          lines: [
            { who: "chloe", mood: "smiling", fr: "Pour se réchauffer… Une petite gorgée ? C'est le whisky de mon grand-père. Avec Thomas, on le sort quand il fait trop froid là-haut." },
            { who: "pauline", mood: "doubted", fr: "Du whisky ? Sur un toit ? Tu es sérieuse ?" },
            { who: "chloe", mood: "smiling", fr: "Une seule gorgée, hein ! Ce n'est pas une soirée étudiante." }
          ],
          choices: [
            { fr: "Allez, une petite gorgée !", flag: "whisky_oui",
              replies: [
                { who: "pauline", mood: "disgusted", fr: "Ouh… Ça brûle !" },
                { who: "chloe", mood: "smiling", fr: "Ha ha ! Tu fais la même tête que Thomas la première fois ! Attends deux minutes, tu vas avoir chaud." }
              ],
              think: "Ça brûle… mais c'est vrai, j'ai déjà moins froid." },
            { fr: "Non merci, je préfère rester sage ce soir.", flag: "whisky_non",
              replies: [
                { who: "chloe", mood: "smiling", fr: "Pas de problème ! J'avais prévu le coup : du thé bien chaud dans mon thermos." },
                { who: "pauline", mood: "smiling", fr: "Parfait. Tu penses vraiment à tout !" }
              ] }
          ] },

        { id: "d4_confidences", place: "toit", time: "nuit", mood: "cozy", image: "{whisky_oui:img/mavie/toit-assises.jpg|img/mavie/toit-rires.jpg}",
          narration: "{whisky_oui:ვისკიმ ორივე მალე გაგვათბო და სიცილი აღარ გვჩერდებოდა|ქლოემ ორ ფინჯანში ცხელი ჩაი ჩამოასხა და ხელები ნელ-ნელა გამითბა}… მერე ქლოე გაჩუმდა, ქალაქის შუქებს გახედა და პირველად დაიწყო საუბარი საკუთარ თავზე.",
          lines: [
            { who: "chloe", mood: "normal", fr: "Tu sais pourquoi j'écris des chansons ?" },
            { who: "pauline", mood: "normal", fr: "Non… Dis-moi." },
            { who: "chloe", mood: "doubted", fr: "Quand j'étais petite, mes parents se disputaient tout le temps. Thomas me prenait par la main, on montait ici, et il me disait : “Chante, Chloé. Chante plus fort que leurs cris.”" },
            { who: "chloe", mood: "smiling", fr: "Alors j'ai chanté. Et je ne me suis jamais arrêtée." },
            { who: "pauline", mood: "smiling", fr: "Thomas est un frère génial." },
            { who: "chloe", mood: "smiling", fr: "Le meilleur. Un jour, je veux remplir une vraie salle. L'Olympia ! Et lui, au premier rang, avec son tablier de serveur." },
            { who: "chloe", mood: "smiling", fr: "{whisky_oui:Bon, je crois que le whisky me rend bavarde…|Pardon, je parle, je parle…} Et toi, Pauline ? Pourquoi Paris ?" }
          ],
          choices: [
            { fr: "J'ai tout perdu… alors j'ai voulu tout recommencer.", rel: { chloe: 1 },
              replies: [{ who: "chloe", mood: "smiling", fr: "Paris, c'est parfait pour ça. Ici, personne ne te demande d'où tu viens." }] },
            { fr: "C'est une longue histoire. Je te la raconterai un autre soir.",
              replies: [{ who: "chloe", mood: "smiling", fr: "Pas de souci. Quand tu veux." }] }
          ] },

        // first the message from Thomas…
        { id: "d4_message", place: "toit", time: "nuit", mood: "tense", image: "img/mavie/toit-message.jpg", music: "mystere",
          narration: "უცებ ქლოეს ტელეფონი აზუზუნდა. ეკრანზე ეწერა: თომა. 22:14.",
          lines: [
            { who: "thomas", mood: "doubted", fr: "“Tu peux venir là tout de suite avec Pauline ? Je veux vous parler d'un truc. C'est urgent.”" },
            { who: "chloe", mood: "doubted", fr: "À cette heure-ci ? Il ne m'écrit jamais comme ça…" },
            { who: "pauline", mood: "doubted", fr: "Il est où ?" },
            { who: "chloe", mood: "normal", fr: "Au café, sûrement. Il ferme à dix heures et demie." }
          ],
          think: "Avec moi ? Qu'est-ce qu'il veut me dire, à moi ?",
          next: "გაგრძელება" },

        // … then the shadow in the street
        { id: "d4_ombre", place: "toit", time: "nuit", mood: "mystery", image: "img/mavie/toit-silhouette.jpg", box: "top",
          narration: "ქლოე უკვე წამოდგა, რომ წავსულიყავით, როცა უეცრად გაშეშდა და მოაჯირს ჩაეჭიდა. ქვემოთ, ჩვენი სახლის შესასვლელთან, ვიღაც იდგა. თავიდან ფეხებამდე შავებში, სახე დაფარული. გარშემო მიიხედა… და საფოსტო ყუთში კონვერტი ჩააგდო.",
          lines: [
            { who: "chloe", mood: "doubted", fr: "Pauline… Regarde, en bas. Devant la porte." },
            { who: "pauline", mood: "doubted", fr: "Qui c'est ?" },
            { who: "chloe", mood: "angry", fr: "Encore lui. Il vient chaque semaine. Toujours la nuit. Toujours en noir." }
          ],
          next: "გაგრძელება" },

        // Chloé tells Catherine's story (Pauline doesn't know it: she was at the café with Chloé in Episode 3)
        { id: "d4_histoire", place: "toit", time: "nuit", mood: "mystery", image: "img/mavie/toit-silhouette.jpg", box: "top", unless: "lettres_henri",
          narration: "ქლოემ ხმას დაუწია და ჩურჩულით მომიყვა ამბავი, რომელიც მთელმა სახლმა იცოდა.",
          lines: [
            { who: "chloe", mood: "normal", fr: "Tu connais Madame Robert ? Catherine, la dame tout en haut… juste sous nos pieds ?" },
            { who: "pauline", mood: "normal", fr: "Oui, c'est ma voisine. Elle est venue chez moi le premier jour." },
            { who: "chloe", mood: "doubted", fr: "Son mari, Henri, est mort il y a trois ans. Dans ses bras. Depuis, toutes les horloges de son appartement sont arrêtées." },
            { who: "chloe", mood: "doubted", fr: "Et chaque semaine, elle reçoit une lettre. Une lettre signée seulement : “H.”" },
            { who: "pauline", mood: "doubted", fr: "H… comme Henri ?" },
            { who: "chloe", mood: "angry", fr: "C'est ce qu'elle croit. Elle les lit, elle les relit, elle les garde toutes. Elle pense que son mari lui écrit… de là-haut." },
            { who: "chloe", mood: "doubted", fr: "Moi, je ne crois pas aux fantômes. Je suis sûre que c'est ce type, en bas, qui écrit les lettres." }
          ],
          think: "Quelqu'un joue avec le cœur d'une vieille dame… ou quelqu'un essaie de la protéger ?",
          next: "გაგრძელება" },
        // Pauline already knows it (she was at Catherine's in Episode 3): she tells it to Chloé
        { id: "d4_histoire_c", place: "toit", time: "nuit", mood: "mystery", image: "img/mavie/toit-silhouette.jpg", box: "top", requires: "lettres_henri",
          narration: "ერთბაშად ყველაფერი გამახსენდა: გაჩერებული საათები, მესამე ფინჯანი, წერილები… და ქლოეს ჩურჩულით ვუთხარი.",
          lines: [
            { who: "pauline", mood: "doubted", fr: "Chloé… Les lettres de Catherine. Celles qui sont signées “H.”" },
            { who: "chloe", mood: "doubted", fr: "Tu es au courant, toi aussi ?" },
            { who: "pauline", mood: "normal", fr: "Je suis allée chez elle, le jour où je t'ai annulée. Elle m'a tout raconté : Henri, les horloges arrêtées à seize heures douze, la troisième tasse… et les lettres." },
            { who: "pauline", mood: "doubted", fr: "La dernière parlait de moi. “Une nouvelle voisine… un joli prénom.” Comment un mort peut savoir ça ?" },
            { who: "chloe", mood: "angry", fr: "Un mort, non. Mais quelqu'un qui vit tout près, oui." },
            { who: "chloe", mood: "doubted", fr: "Ça fait des mois que je vois ce type, d'ici. Je suis sûre que c'est lui qui écrit les lettres." }
          ],
          think: "Alors ce n'est pas Henri… Quelqu'un nous observe. Quelqu'un sait que je suis là.",
          next: "გაგრძელება" },

        // the MAJOR choice: follow the shadow, or go to Thomas who is waiting
        { id: "d4_dilemme", place: "toit", time: "nuit", mood: "tense", image: "img/mavie/toit-silhouette.jpg", box: "top", major: true,
          narration: "ქვემოთ ჩრდილი ნელა დაიძრა ქუჩის ბოლოსკენ. ქლოეს ტელეფონი ისევ აზუზუნდა — ისევ თომა: « Vous venez ? C'est vraiment urgent. » ქლოემ ჯერ ტელეფონს დახედა, მერე ქუჩას… მერე მე.",
          lines: [
            { who: "chloe", mood: "doubted", fr: "Si on le suit maintenant, on saura peut-être enfin qui c'est. Mais Thomas… il ne m'a jamais écrit “urgent”. Jamais." },
            { who: "chloe", mood: "angry", fr: "C'est toi qui décides, Pauline. Vite !" }
          ],
          choices: [
            { fr: "On va suivre le mec mystérieux", action: true, icon: "fa-user-secret", img: "img/mavie/toit-silhouette.jpg", flag: "suivi_ombre", consequence: true,
              replies: [{ who: "chloe", mood: "angry", fr: "Vite, avant qu'on le perde ! Thomas attendra." }] },
            { fr: "On va voir Thomas", action: true, icon: "fa-mug-hot", img: "img/mavie/toit-message.jpg", face: "thomas", flag: "chez_thomas", consequence: true,
              replies: [{ who: "chloe", mood: "doubted", fr: "Tu as raison… Thomas d'abord. Mais ce type, on le retrouvera." }] }
          ] },

        // ----- path 1: they follow the shadow… and lose it -----
        { id: "d4_poursuite", place: "rue", time: "nuit", mood: "tense", image: "img/mavie/rue-cachees.jpg", music: "poursuite", requires: "suivi_ombre",
          narration: "კიბეებზე ორ-ორ საფეხურს ვახტებოდით. ქუჩაში რომ გავედით, ჩრდილი ჩვენგან ორმოცდაათიოდე მეტრში მიდიოდა — ნელა, აუჩქარებლად. კედლებს მიყოლებით მივპარავდით… უცებ ჩრდილი გაჩერდა და თავი ოდნავ მოაბრუნა. ქლოემ მკლავში ხელი მტაცა და სამშენებლო ღობის უკან ჩავიმალეთ.",
          lines: [
            { who: "chloe", mood: "doubted", fr: "Baisse-toi !" },
            { who: "pauline", mood: "doubted", fr: "On nous a vues ?" },
            { who: "chloe", mood: "doubted", fr: "Je ne sais pas… Ne bouge pas. Ne respire même pas." }
          ],
          think: "Mon cœur bat si fort… Il va l'entendre.",
          next: "გაგრძელება" },

        { id: "d4_perdue", place: "rue", time: "nuit", mood: "tense", image: "img/mavie/rue-cachees.jpg", box: "top", requires: "suivi_ombre",
          narration: "რამდენიმე წამი ჩრდილი უძრავად იდგა. მერე ისევ დაიძრა… ჯერ ნელა, მერე სულ უფრო სწრაფად, და კუთხეში მოუხვია. როცა ჩვენც იქ მივირბინეთ, აღარავინ იყო. მხოლოდ ცარიელი ქუჩა, ფარნები და გუბეებში არეკლილი შუქი.",
          lines: [
            { who: "chloe", mood: "angry", fr: "Non, non, non ! Disparu !" },
            { who: "pauline", mood: "doubted", fr: "Il savait qu'on le suivait. Il a joué avec nous." },
            { who: "chloe", mood: "crying", fr: "On ne sait toujours rien. Rien du tout." }
          ],
          next: "გაგრძელება" },

        { id: "d4_retour", place: "escalier", time: "nuit", mood: "mystery", image: "img/mavie/hall-nuit.jpg", music: "mystere", requires: "suivi_ombre", major: true,
          narration: "უკან, ჩვენს სახლში ჩუმად დავბრუნდით. სადარბაზოში, საფოსტო ყუთებთან, ორივე გავშეშდით: კატრინის ყუთიდან თეთრი კონვერტის კიდე მოჩანდა. ის, რომელიც ცოტა ხნის წინ ჩააგდო.",
          lines: [
            { who: "chloe", mood: "doubted", fr: "C'est sa lettre… Regarde, l'enveloppe n'est même pas collée." },
            { who: "pauline", mood: "doubted", fr: "On la lit ? Ou on la laisse à Catherine ?" },
            { who: "chloe", mood: "doubted", fr: "Si on la lit, on saura peut-être ce qu'il veut. Mais ce n'est pas à nous…" }
          ],
          choices: [
            { fr: "On la prend et on la lit", action: true, icon: "fa-envelope-open-text", img: "img/mavie/hall-nuit.jpg", flag: "lettre_lue", consequence: true,
              replies: [{ who: "chloe", mood: "doubted", fr: "Vite, avant que quelqu'un descende. Lis à voix basse." }] },
            { fr: "On la laisse pour Catherine", action: true, icon: "fa-hand", img: "img/mavie/catherine-porte.jpg", face: "catherine", flag: "lettre_laissee", consequence: true,
              replies: [{ who: "chloe", mood: "normal", fr: "Tu as raison. C'est sa lettre. Pas la nôtre." }] }
          ] },

        { id: "d4_lettre_lue", place: "escalier", time: "nuit", mood: "mystery", image: "img/mavie/hall-nuit.jpg", music: "horreur", requires: "lettre_lue",
          narration: "კონვერტი ფრთხილად ამოვიღე. შიგნით ერთი ფურცელი იდო, ლამაზი, დახრილი ხელით ნაწერი. ჩურჩულით წავიკითხე:",
          lines: [
            { who: "pauline", mood: "doubted", fr: "“Ma belle, comme tu me manques. Si seulement je pouvais venir te serrer encore dans mes bras. Mais ne t'inquiète pas, ce moment viendra bientôt… — H.”" },
            { who: "chloe", mood: "angry", fr: "“Ce moment viendra bientôt”… C'est une promesse ou une menace ?" },
            { who: "pauline", mood: "doubted", fr: "{lettres_henri:C'est la même écriture que sur la lettre de Catherine… exactement la même.|On dirait vraiment une lettre d'amour… d'un mari à sa femme.}" },
            { who: "chloe", mood: "doubted", fr: "Remets-la dans la boîte. Comme si on n'avait rien vu." }
          ],
          think: "Il veut venir la voir… Mais qui est-il ?",
          next: "გაგრძელება" },
        { id: "d4_lettre_laissee", place: "escalier", time: "nuit", mood: "mystery", image: "img/mavie/hall-nuit.jpg", requires: "lettre_laissee",
          narration: "კონვერტი ყუთში ბოლომდე ჩავუშვი, რომ აღარ გამოჩენილიყო. ხვალ დილით კატრინი მას იპოვის… და ისევ ეგონება, რომ ანრიმ მისწერა.",
          lines: [
            { who: "pauline", mood: "doubted", fr: "Demain matin, elle va la lire… et elle va encore croire que c'est Henri." },
            { who: "chloe", mood: "normal", fr: "Peut-être. Mais on va trouver qui se cache derrière ce “H.”. Promis." }
          ],
          think: "J'ai fait le bon choix… je crois.",
          next: "გაგრძელება" },

        { id: "d4_on_arrive", place: "escalier", time: "nuit", mood: "tense", image: "img/mavie/hall-nuit.jpg", music: "mystere", requires: "suivi_ombre",
          narration: "ამ დროს ქლოეს ტელეფონი ისევ აზუზუნდა. ისევ თომა იყო.",
          lines: [
            { who: "thomas", mood: "doubted", fr: "“Vous venez ?”" },
            { who: "chloe", mood: "normal", fr: "“Oui, on arrive !”" },
            { who: "chloe", mood: "doubted", fr: "Allez, viens. Il nous attend depuis une heure… et Thomas ne s'inquiète jamais pour rien." }
          ],
          think: ["On n'a rien trouvé… et il nous a vues.", "Qu'est-ce que Thomas veut nous dire de si urgent ?"] },

        // ----- path 2: they go to Thomas… and he has something for Pauline -----
        { id: "d4_thomas", place: "cafe", time: "nuit", mood: "tense", image: "img/mavie/cafe-nuit.jpg", music: "mystere",
          narration: "{suivi_ombre:კაფემდე სირბილით მივედით. |}კაფე უკვე დაკეტილი იყო, სკამები მაგიდებზე ამოებრუნებინათ, შიგნით მხოლოდ რამდენიმე ნათურა ენთო. თომა დახლთან იდგა — სერიოზული, მისთვის სრულიად უჩვეულოდ სერიოზული.",
          lines: [
            { who: "thomas", mood: "doubted", fr: "{suivi_ombre:Ah, enfin ! Ça fait une heure que je vous attends ! Fermez la porte derrière vous.|Ah, enfin ! Fermez la porte derrière vous.}" },
            { who: "chloe", mood: "doubted", fr: "Thomas, tu nous fais peur. Qu'est-ce qui se passe ?" },
            { who: "thomas", mood: "doubted", fr: "Cet après-midi, un type est venu ici. Tout en noir, une capuche… Je n'ai même pas vu son visage. Il n'a rien commandé." },
            { who: "thomas", mood: "normal", fr: "Il m'a posé des questions sur toi, Pauline. Ton nom. Ton étage. Depuis quand tu habites ici." },
            { who: "pauline", mood: "doubted", fr: "Sur moi ?! Et tu as répondu quoi ?" },
            { who: "thomas", mood: "angry", fr: "Rien ! J'ai dit que je ne connaissais pas de Pauline. Mais avant de partir… il a laissé ça sur le comptoir." }
          ],
          next: "გაგრძელება" },

        { id: "d4_enveloppe", place: "cafe", time: "nuit", mood: "mystery", image: "img/mavie/cafe-nuit.jpg", music: "horreur",
          narration: "თომამ დახლზე თეთრი კონვერტი დადო. ზედ ლამაზი, დახრილი ხელით ეწერა: « Pour Pauline ». ქვედა კუთხეში კი — მხოლოდ ერთი ასო: « H. »",
          lines: [
            { who: "chloe", mood: "doubted", fr: "“H.”… Comme sur les lettres de Catherine." },
            { who: "pauline", mood: "doubted", fr: "Pour moi… Mais pourquoi moi ?" },
            { who: "chloe", mood: "doubted", fr: "{suivi_ombre:Thomas… ce soir, on l'a vu devant notre porte. On l'a suivi, mais il nous a semées. C'était le même type.|Et ce soir, sur le toit, on a vu quelqu'un en noir devant notre porte. Thomas… c'était le même type.}" },
            { who: "thomas", mood: "normal", fr: "Je ne l'ai pas ouverte. C'est à toi de décider, Pauline." }
          ],
          think: "Mes mains tremblent…",
          next: "გაგრძელება" },

        { id: "d4_ouvrir", place: "appart", time: "nuit", mood: "mystery", image: "img/mavie/salon-nuit.jpg", music: "mystere",
          narration: "შუაღამე იყო, როცა სახლში დავბრუნდი. დივანზე ჩამოვჯექი. კონვერტი წინ, მაგიდაზე იდო… და მე მას ვუყურებდი.",
          think: "Je l'ouvre maintenant… ou j'attends demain, avec Chloé et Thomas ?",
          choices: [
            { fr: "Je l'ouvre maintenant.", action: true, flag: "lettre_ouverte",
              replies: [{ who: "pauline", mood: "doubted", fr: "“Ne dites rien à Catherine. Pas encore. — H.”" }],
              think: ["Pas encore ? Pourquoi ?", "Qui es-tu, H. ? Et qu'est-ce que tu me veux ?"] },
            { fr: "J'attends demain, avec Chloé et Thomas.", action: true, flag: "lettre_fermee",
              replies: [{ who: "pauline", mood: "doubted", fr: "Pas ce soir. Demain. Pas toute seule." }],
              think: ["Je la mets dans le tiroir… mais je n'arrête pas de la regarder.", "Qui es-tu, H. ? Et qu'est-ce que tu me veux ?"] }
          ] }
    ];

    function day4Journal(flags) {
        const p = [];
        p.push(`Ce matin, **la pluie** m'a réveillée à sept heures. J'adore ce bruit. ` +
            (flags.d4_lait ? `Je me suis fait **un lait chaud au miel et à la cannelle**, comme quand j'étais petite.` : `Je me suis fait **un café bien fort**.`));
        p.push(!flags.d4_pardon
            ? `À seize heures, j'ai retrouvé **Chloé** devant le café. On a marché pendant des heures dans **Paris après la pluie**.`
            : `À seize heures, j'ai retrouvé **Chloé** devant le café. Elle m'a pardonné la dernière fois… et j'ai appris que **Thomas est son frère** et qu'elle **chante au café tous les vendredis** ! Ensuite, on a marché pendant des heures dans **Paris après la pluie**.`);
        p.push(`Le soir, elle m'a montré **son endroit secret** : **le toit de notre immeuble**, avec des petites lumières et la tour Eiffel au loin. ` +
            (flags.whisky_oui ? `On a bu **une gorgée du whisky de son grand-père**. Ça brûlait !` : `Elle m'a proposé du whisky, mais j'ai préféré **le thé de son thermos**.`));
        p.push(`Elle m'a raconté pourquoi elle écrit des chansons : enfant, **Thomas** l'emmenait sur ce toit et lui disait de **chanter plus fort que les disputes** de leurs parents.`);
        p.push(`Puis Thomas a écrit : **« Venez tout de suite. C'est urgent. »** Et au même moment, en bas, **quelqu'un tout en noir** a mis une enveloppe dans la boîte aux lettres… Chloé pense que c'est **ce type qui écrit les lettres « H. »** de Catherine.`);
        if (flags.suivi_ombre) {
            p.push(`**On l'a suivi.** Mais il nous a vues… et il a **disparu** au coin de la rue.`);
            p.push(flags.lettre_lue
                ? `En rentrant, on a vu **sa lettre** dans la boîte de Catherine. L'enveloppe n'était pas collée… **On l'a lue** : « Ma belle, comme tu me manques. Si seulement je pouvais venir te serrer encore dans mes bras. Mais ne t'inquiète pas, ce moment viendra bientôt… — H. » **Une promesse ou une menace ?**`
                : `En rentrant, on a vu **sa lettre** dans la boîte de Catherine. **On ne l'a pas lue** : elle est pour Catherine, pas pour nous.`);
            p.push(`Thomas a encore écrit : « Vous venez ? » Chloé a répondu : **« Oui, on arrive ! »**`);
        }
        p.push(`${flags.suivi_ombre ? "Au café" : "On est allées voir **Thomas**. Au café"}, il nous a raconté : ce type en noir est venu cet après-midi, il a posé **des questions sur moi**… et il a laissé **une enveloppe pour moi**, signée **« H. »**.`);
        p.push(flags.lettre_ouverte
            ? `Je l'ai ouverte : **« Ne dites rien à Catherine. Pas encore. »** Pourquoi ? Qu’est-ce qu’on ne doit pas lui dire ?`
            : `Je ne l'ai pas encore ouverte. Elle est dans mon tiroir… **Demain**, avec Chloé et Thomas.`);
        return p.join("\n\n");
    }

    function day3Journal(flags) {
        if (flags.cancel_catherine || flags.pauline_chante || flags.chloe_chante || flags.c_creme || flags.c_chocolat) {
            const q = [];
            q.push(`Ce matin, je suis allée **au café** avec **Chloé**. Surprise : **Thomas**, le serveur, c'est **son grand frère** !`);
            q.push(`Les papiers qu'elle avait fait tomber le premier jour, ce sont **ses chansons**. Elle écrit, elle compose, et elle chante **au café, tous les vendredis soir**, sur la petite scène de l'autre côté.`);
            q.push(`Mais ce soir, elle avait **de la fièvre** et mal à la gorge… Alors elle m'a proposé de **chanter à sa place** !`);
            q.push(flags.pauline_chante
                ? `Et… **j'ai chanté**. Devant des inconnus ! Mes jambes tremblaient, mais je l'ai fait. **Je n'arrive toujours pas à y croire.**`
                : `J'étais trop timide. C'est **Chloé** qui a chanté, malgré sa gorge. Elle était **magnifique**.`);
            return q.join("\n\n");
        }
        const p = [];
        p.push(`Ce matin, je suis montée chez **Catherine**, sous le toit. Son appartement sent **la lavande**.` +
            (flags.the_coco ? ` Elle m'a servi **un thé** et **un gâteau à la noix de coco**.` : ` Elle m'a servi **un café** et **un gâteau aux cerises**.`));
        p.push(`Sur la table, il y avait **trois tasses**. La troisième était pour **Henri**, son mari… mort il y a **trois ans**. Toutes ses horloges sont arrêtées à **seize heures douze**, l'heure de sa mort.`);
        p.push(`Elle m'a appelée **Hélène** : c'est sa fille, qui ne vient plus la voir.` + (flags.joue_helene ? ` J'ai répondu comme si j'étais Hélène… Je ne sais pas si j'ai bien fait.` : ``));
        p.push(`Et puis, la photo : **mon appartement était le sien**. Hier, elle est venue chez moi pour **sentir encore la présence d'Henri**… mais l'appartement était vide. Elle a pleuré.`);
        p.push(`Le plus étrange : **Henri lui écrit**. Chaque semaine, une lettre arrive. Celle de ce matin disait : « Dis bonjour à notre nouvelle voisine. Elle a **un joli prénom**. » Elle était signée seulement : **H.**`);
        p.push(`Comment peut-il savoir que je suis là ? **Il est mort il y a trois ans.** Je n'arrive pas à dormir…`);
        return p.join("\n\n");
    }

    // Pauline's diary of Day 1, in French (**bold** = important; empty line = new paragraph)
    function day1Journal(flags) {
        const p = [];
        p.push(`Ce matin, **le froid** m'a réveillée à sept heures. Je n'avais aucune envie de sortir du lit...`);
        p.push(flags.drink_the
            ? `Je me suis préparé **un thé bien chaud**, je me suis installée sur le canapé avec mon plaid, et je regardais par la fenêtre.`
            : `Je me suis préparé **un bon café chaud**, je me suis installée sur le canapé avec mon plaid, et je regardais par la fenêtre.`);
        p.push(`Soudain, quelqu'un a frappé à la porte : ma voisine, **Catherine Robert**. Elle habite ici depuis **presque vingt ans**.` +
            (flags.excuse_catherine ? ` J'avais honte du **bordel** dans mon appartement, mais elle est entrée quand même !` : ` Je l'ai invitée à prendre **un petit café**.`));
        p.push(`Elle est **très curieuse**, mais aussi très gentille. Elle m'a dit de la **tutoyer** !`);
        p.push(`Ensuite, je suis descendue prendre mon petit-déjeuner au **café d'en bas**. En entrant, j'ai bousculé **une fille rousse** et ses papiers sont tombés par terre. ` +
            (flags.helped_chloe ? `J'ai voulu l'aider, mais elle m'a très mal parlé ! **Quelle drôle de fille…**` : `Je ne l'ai pas aidée : c'est **elle** qui m'est rentrée dedans !`));
        p.push(`Le serveur s'appelle **Thomas**. Il est très sympa. J'ai pris **un pain au chocolat** et **un café allongé**.`);
        p.push(flags.read_book
            ? `Ensuite, j'ai lu **mon livre**. Quelle histoire ! Je ne pensais pas qu'elle allait **se développer comme ça**.`
            : `Ensuite, j'ai écouté **de la musique** en regardant **la pluie** par la fenêtre. On voyait même **la tour Eiffel** !`);
        p.push(`Demain matin, je vais **chez Catherine** pour un café. **Une nouvelle vie commence.**`);
        return p.join("\n\n");
    }

    // ---------- for the menu (Georgian) ----------
    const PEOPLE_KA = {
        catherine: "ჩემი მეზობელი, 67 წლის. ამ სახლში თითქმის ოცი წელია ცხოვრობს — იცნობს კედლებს, კიბეებს და თითქმის ყველას. ძალიან ცნობისმოყვარეა, მაგრამ თბილი.",
        thomas: "ქვემოთ, კაფეში მიმტანი. მეგობრული და მომღიმარი — პირველივე დღეს გავიცანი.",
        chloe: "დაახლოებით ჩემი ასაკის წითური გოგონა. კაფეში შესვლისას დავეჯახე. მისი სახელი ჯერ არ ვიცი…",
        chloe_known: "ქლოე, 21 წლის. ჩემს ზედა სართულზე ცხოვრობს. პატარა შავი კატა ჰყავს — ის, რომელიც ღამით ჩემს კარს მოადგა. ჯერ არ ვიცი, მეგობრები ვიქნებით თუ არა…",
        helene: "კატრინის ქალიშვილი. ჯერ მხოლოდ ფოტოზე მინახავს. მამის დაკრძალვის შემდეგ დედასთან აღარ მოსულა… რატომ?"
    };
    const PLACES_KA = {
        appart: ["Mon appartement", "ჩემი ახალი ბინა პარიზის მე-7 ოლქში. ჯერ კიდევ სავსეა გაუხსნელი ყუთებით."],
        escalier: ["La cage d'escalier", "სადარბაზო და კიბე — აქ ხდება პირველი შეხვედრები მეზობლებთან."],
        rue: ["Rue Cler", "მე-7 ოლქის ქუჩა: საცხობები, ყვავილები და დილის კაფეები."],
        cafe: ["Le café d'en bas", "კაფე ჩემი სახლის ქვემოთ: ყავის სუნი, წიგნების თარო, მყუდრო კუთხეები, მიმტანი თომა — და მეორე კუთხეში პატარა სცენა, სადაც ქლოე პარასკევობით მღერის."],
        catherine: ["Chez Catherine", "კატრინის ბინა სხვენში: ლავანდის სუნი, ძველი ფოტოები და საათები, რომლებიც 16:12-ზე გაჩერდა."],
        boulangerie: ["La boulangerie", "უბნის საცხობი — თბილი ბაგეტები და კრუასანები."],
        marche: ["Le marché", "ღია ბაზარი: ხილი, ყველი და ყვავილები."],
        seine: ["Les quais de Seine", "სენის სანაპირო, ხიდები და შორს — ეიფელის კოშკი."],
        musee: ["Musée d'Orsay", "ძველი სადგური, დღეს — იმპრესიონისტების მუზეუმი."],
        parc: ["Le Champ-de-Mars", "მწვანე პარკი ეიფელის კოშკის ფეხთით."],
        metro: ["Métro École Militaire", "მეტროს სადგური ჩემს უბანში."],
    };

    return { HERO, CHARS, IMAGES, PLACES, TIMES, READY, PLAN, DAY1, day1Journal, DAY2, day2Journal, DAY3, day3Journal, DAY4, day4Journal, PEOPLE_KA, PLACES_KA };
})();
