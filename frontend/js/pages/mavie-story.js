// ============================================================
// "Ma vie à Paris" — the STORY (version 2: Pauline Chevalier, 7e arrondissement)
// The heroine: Pauline Chevalier, 25, has just moved into a flat in the 7th arrondissement.
// Narration in Georgian (first person: "მე"), all dialogue in French, no translations.
// Day 1 written by the teacher. Next days: added here when they are written (READY = how many days are playable).
//
// Scene fields:
//   place, time (matin/midi/soir/nuit), mood, weather, image (a picture only for this scene), narration (Georgian), think (string or list),
//   lines [{who, fr}], choices [{fr, action?, replies:[{who, fr}], think?, after?, flag?, consequence?, rel?}],
//   music: "cozy" = the cozy café music starts (and keeps playing in the next scenes) · music: "stop" = it stops
//   sfx: "sonnette" = the door bell (with music: "stop" the music ends softly just after the bell)
//   choice.reflect = { image, music: "cozy", thoughts: [short thoughts in French] } = a quiet moment of about 1 minute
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
        chloe: { name: "Chloé", alias: "La fille rousse", knows: "knows_chloe", role: "კაფეში დამეჯახა", faces: { normal: "img/mavie/chloe-normal.jpg", smiling: "img/mavie/chloe-smiling.jpg", doubted: "img/mavie/chloe-doubted.jpg", angry: "img/mavie/chloe-angry.jpg", crying: "img/mavie/chloe-crying.jpg", disgusted: "img/mavie/chloe-disgusted.jpg" },
            bio: "Chloé Bernard, 21, red hair, green jacket. Bumped into Pauline at the café door. Proud and prickly.",
            look: { bg: "#e5efd9", skin: "#f3d2b8", hair: "#c2501f", style: "long", top: "#4d6b35", acc: ["freckles"] } }
    };

    // pictures from the teacher (frontend/img/mavie/...). Empty = the drawn picture is used.
    // "place" for every time of day, or "place-time" for one time only (matin / midi / soir / nuit).
    const IMAGES = {
        appart: "img/mavie/appart.jpg",
        escalier: "img/mavie/porte.jpg",
        cafe: "img/mavie/cafe.jpg",
        home: "img/mavie/cafe-fenetre.jpg",   // the picture of the game's menu
    };

    const PLACES = ["appart", "escalier", "rue", "cafe", "boulangerie", "marche", "seine", "musee", "parc", "metro", "librairie", "toit", "mairie", "soiree", "ecole", "puces"];
    const TIMES = ["matin", "midi", "soir", "nuit"];

    // ---------- the days ----------
    const READY = 1;   // days that can be played now
    const PLAN = [
        { d: 1, title: "Un matin froid", endPlace: "cafe", endTime: "matin", flags: { drink_cafe: "made herself a coffee", drink_the: "made herself a tea", invited_catherine: "invited Madame Robert in right away", excuse_catherine: "wanted to say goodbye because the flat was messy", helped_chloe: "helped the red-haired girl (Chloé) pick up her papers at the café — Chloé was rude", ignored_chloe: "did not help the red-haired girl (Chloé) who bumped into her at the café", read_book: "read a book at the café", listened_music: "listened to music looking out of the café window" } }
    ];

    // ---------- DAY 1 ----------
    const DAY1 = [
        { id: "reveil", place: "appart", time: "matin", mood: "cozy", music: "cozy",
          narration: "დილის სუსხმა 7 საათზე გამაღვიძა. ძალიან მციოდა და საწოლიდან ადგომის არანაირი სურვილი არ მქონდა.",
          think: ["უნდა ავდგე… უამრავი საქმე მაქვს გასაკეთებელი.", "ძალიან ცივა, რამე ცხელი უნდა მოვიმზადო."],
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
          think: "სახლი ძალიან არეული მაქვს. შემოვიპატიჟო სახლში თუ დავემშვიდობო?",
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
              think: "ის თვითონ დამეჯახა. თავის თავს თვითონ მიხედავს.",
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
          think: "წიგნი წავიკითხო თუ მუსიკა მოვუსმინო?",
          choices: [
            { fr: "Lire un livre", action: true, icon: "fa-book-open", flag: "read_book",
              reflect: { image: "img/mavie/cafe-lecture.jpg", music: "cozy", thoughts: [
                "Quel livre passionnant… je n'arrive plus à m'arrêter.",
                "Je n'aurais jamais imaginé que l'histoire se développe comme ça.",
                "L'héroïne me ressemble un peu : elle aussi recommence tout à zéro.",
                "Parfois, un livre arrive juste au moment où on en a besoin.",
                "L'odeur du café, le bruit des pages, une musique douce… c'est parfait.",
                "Je me demande où l'auteur a trouvé cette idée.",
                "Ce chapitre, on dirait qu'il parle de moi.",
                "Ce pain au chocolat est exactement comme il doit être à Paris.",
                "Je crois que je viendrai souvent lire dans ce café.",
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
                "Cette musique va parfaitement avec mon humeur.",
                "Une nouvelle ville, de nouveaux voisins, une nouvelle vie…",
                "Madame Robert est curieuse, mais je crois que ce sera une bonne voisine.",
                "Et cette fille rousse… je me demande qui elle est.",
                "Un jour, j'irai aussi dans le petit bistro au coin de la rue.",
                "Parfois, regarder par la fenêtre suffit pour être heureuse."
              ] } }
          ] },

        { id: "fin_livre", place: "cafe", time: "matin", mood: "cozy", image: "img/mavie/cafe-lecture.jpg", requires: "read_book",
          narration: "წიგნი დავხურე და ბოლო ყლუპი ყავა მოვსვი. ჩემი პირველი დილა პარიზის ამ პატარა კუთხეში ნამდვილად თბილი გამოდგა. ჩემი ახალი ცხოვრება დაიწყო.",
          next: "დღის დასრულება" },
        { id: "fin_musique", place: "cafe", time: "matin", mood: "cozy", image: "img/mavie/cafe-fenetre.jpg", unless: "read_book", alt: true,
          narration: "ყურსასმენები მოვიხსენი და ბოლო ყლუპი ყავა მოვსვი. ჩემი პირველი დილა პარიზის ამ პატარა კუთხეში ნამდვილად თბილი გამოდგა. ჩემი ახალი ცხოვრება დაიწყო.",
          next: "დღის დასრულება" }
    ];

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
        chloe: "დაახლოებით ჩემი ასაკის წითური გოგონა. კაფეში შესვლისას დავეჯახე. მისი სახელი ჯერ არ ვიცი…"
    };
    const PLACES_KA = {
        appart: ["Mon appartement", "ჩემი ახალი ბინა პარიზის მე-7 ოლქში. ჯერ კიდევ სავსეა გაუხსნელი ყუთებით."],
        escalier: ["La cage d'escalier", "სადარბაზო და კიბე — აქ ხდება პირველი შეხვედრები მეზობლებთან."],
        rue: ["Rue Cler", "მე-7 ოლქის ქუჩა: საცხობები, ყვავილები და დილის კაფეები."],
        cafe: ["Le café d'en bas", "კაფე ჩემი სახლის ქვემოთ: ყავის სუნი, წიგნების თარო, მყუდრო კუთხეები და მიმტანი თომა."],
        boulangerie: ["La boulangerie", "უბნის საცხობი — თბილი ბაგეტები და კრუასანები."],
        marche: ["Le marché", "ღია ბაზარი: ხილი, ყველი და ყვავილები."],
        seine: ["Les quais de Seine", "სენის სანაპირო, ხიდები და შორს — ეიფელის კოშკი."],
        musee: ["Musée d'Orsay", "ძველი სადგური, დღეს — იმპრესიონისტების მუზეუმი."],
        parc: ["Le Champ-de-Mars", "მწვანე პარკი ეიფელის კოშკის ფეხთით."],
        metro: ["Métro École Militaire", "მეტროს სადგური ჩემს უბანში."],
        librairie: ["La librairie", "პატარა წიგნის მაღაზია."],
        toit: ["Le toit", "სახლის სახურავი, საიდანაც მთელი პარიზი ჩანს."],
        mairie: ["La mairie du 7e", "მე-7 ოლქის მერია."],
        soiree: ["La fête", "ფარნები, მუსიკა და მეზობლები."],
        ecole: ["L'école", "ენების სკოლა."],
        puces: ["Les puces", "ძველი ნივთების ბაზრობა."]
    };

    return { HERO, CHARS, IMAGES, PLACES, TIMES, READY, PLAN, DAY1, day1Journal, PEOPLE_KA, PLACES_KA };
})();
