import type { LocaleCode } from '@/i18n/codes'

/**
 * News from the person who makes the site, newest first: the latest shows on the home page.
 * Each in all nine languages.
 */
export interface NewsItem {
  /** YYYY-MM-DD */
  date: string
  title: Record<LocaleCode, string>
  /** Plain paragraphs, in order. */
  body: Record<LocaleCode, string[]>
  /** A last line before the P.S. (good luck in your exams), signed with Helix's smile. */
  closing?: Record<LocaleCode, string>
  /** A postscript, set apart below. */
  ps?: Record<LocaleCode, string>
  /** The P.S. ends with a link to the privacy and terms page. */
  privacyLink?: boolean
}

export const NEWS: NewsItem[] = [
  {
    date: '2026-12-11',
    title: {
      en: "Version 1.4.0: a checklist for new students, and postgraduate study",
      'zh-CN': "1.4.0 上线：新生清单和研究生",
      'zh-TW': "1.4.0 上線：新生清單和研究所",
      ja: "バージョン 1.4.0：新入生チェックリストと大学院",
      ko: "1.4.0 버전: 신입생 체크리스트와 대학원",
      vi: "Bản 1.4.0: danh sách cho tân sinh viên và sau đại học",
      ms: "Versi 1.4.0: senarai semak pelajar baharu dan pascasiswazah",
      id: "Versi 1.4.0: daftar periksa mahasiswa baru dan pascasarjana",
      hi: "वर्ज़न 1.4.0: नए छात्रों की चेकलिस्ट और स्नातकोत्तर",
    },
    body: {
      en: [
        "New students: a checklist from results day to your first week, with a link for each step.",
        "Postgraduate: plan graduate certificates and diplomas like a master's, and see every course in one list.",
        "Lost a page? Back now returns to where you were, and the search lists what you viewed lately.",
      ],
      'zh-CN': [
        "新生：从出分到开学第一周的清单，每一步都能直接点过去。",
        "研究生：研究生证书和文凭也能像硕士一样排，所有课程一个列表就能看全。",
        "找不到刚才的页面？现在按返回会回到原来的位置，搜索框里也会列出最近看过的。",
      ],
      'zh-TW': [
        "新生：從出分到開學第一週的清單，每一步都能直接點過去。",
        "研究所：研究生證書和文憑也能像碩士一樣排，所有課程一個列表就能看全。",
        "找不到剛才的頁面？現在按返回會回到原來的位置，搜尋框裡也會列出最近看過的。",
      ],
      ja: [
        "新入生へ：結果発表から最初の週までのチェックリスト。各ステップからそのページへ移動できます。",
        "大学院：Graduate Certificate と Graduate Diploma も修士と同じように計画でき、全コースを一つの一覧で見られます。",
        "さっきのページが見つからない？戻るで元の位置に戻り、検索には最近見たページが並びます。",
      ],
      ko: [
        "신입생: 결과 발표부터 첫 주까지의 체크리스트, 단계마다 바로 가는 링크가 있어요.",
        "대학원: 수료증과 디플로마도 석사처럼 계획하고, 모든 과정을 한 목록에서 볼 수 있어요.",
        "보던 페이지를 못 찾겠나요? 이제 뒤로 가면 보던 위치로 돌아가고, 검색에 최근 본 페이지가 나와요.",
      ],
      vi: [
        "Tân sinh viên: danh sách từ ngày có kết quả đến tuần đầu, mỗi bước có liên kết.",
        "Sau đại học: lập kế hoạch Graduate Certificate và Diploma như thạc sĩ, xem mọi khóa học trong một danh sách.",
        "Lạc trang? Giờ nút quay lại đưa bạn về đúng chỗ cũ, và ô tìm kiếm liệt kê những gì bạn vừa xem.",
      ],
      ms: [
        "Pelajar baharu: senarai semak dari hari keputusan hingga minggu pertama, dengan pautan untuk setiap langkah.",
        "Pascasiswazah: rancang sijil dan diploma siswazah seperti sarjana, dan lihat semua kursus dalam satu senarai.",
        "Hilang halaman? Butang kembali kini membawa anda ke tempat tadi, dan carian menyenaraikan yang baru dilihat.",
      ],
      id: [
        "Mahasiswa baru: daftar periksa dari hari pengumuman hasil sampai minggu pertama, dengan tautan di tiap langkah.",
        "Pascasarjana: rencanakan sertifikat dan diploma pascasarjana seperti magister, dan lihat semua program dalam satu daftar.",
        "Kehilangan halaman? Tombol kembali kini membawamu ke posisi tadi, dan pencarian menampilkan yang baru dilihat.",
      ],
      hi: [
        "नए छात्र: रिज़ल्ट के दिन से पहले हफ़्ते तक की चेकलिस्ट, हर कदम का लिंक साथ में।",
        "स्नातकोत्तर: ग्रेजुएट सर्टिफ़िकेट और डिप्लोमा भी मास्टर्स की तरह प्लान करें, और सारे कोर्स एक लिस्ट में देखें।",
        "पेज खो गया? अब वापस जाने पर वहीं पहुँचते हैं जहाँ थे, और सर्च में हाल में देखे पेज दिखते हैं।",
      ],
    },
  },
  {
    date: '2026-11-25',
    title: {
      en: "Version 1.1.0: the This semester page",
      'zh-CN': "1.1.0 上线：「本学期」页",
      'zh-TW': "1.1.0 上線：「本學期」頁",
      ja: "バージョン 1.1.0：「今学期」ページ",
      ko: "1.1.0 버전: ‘이번 학기’ 페이지",
      vi: "Bản 1.1.0: trang Học kỳ này",
      ms: "Versi 1.1.0: halaman Semester ini",
      id: "Versi 1.1.0: halaman Semester ini",
      hi: "वर्ज़न 1.1.0: ‘यह सेमेस्टर’ पेज",
    },
    body: {
      en: [
        "The new This semester page tells you which week it is, what's due this week and the key dates coming up, with each subject's assessment timing as the Handbook lists it.",
        "For subjects you've put marks into the final mark calculator, it shows what you have so far and what you need on the final for an H1. You can also add the semester's key dates to your phone's calendar.",
        "And you can now add the site to your phone's home screen and open it with one tap.",
      ],
      'zh-CN': [
        "新的「本学期」页会告诉你现在是第几周、这周要交什么、接下来有哪些重要日期，每门课的考核时间都按 Handbook 列出来。",
        "在期末计算器填过成绩的课，这里会直接显示目前拿了多少分、想拿 H1 期末要考多少。你也可以把整个学期的重要日期加到手机日历。",
        "还有，现在可以把网站装到手机桌面，一点就打开。",
      ],
      'zh-TW': [
        "新的「本學期」頁會告訴你現在是第幾週、這週要交什麼、接下來有哪些重要日期，每門課的考核時間都按 Handbook 列出來。",
        "在期末計算器填過成績的課，這裡會直接顯示目前拿了多少分、想拿 H1 期末要考多少。你也可以把整個學期的重要日期加到手機行事曆。",
        "還有，現在可以把網站裝到手機桌面，一點就打開。",
      ],
      ja: [
        "新しい「今学期」ページでは、今が第何週か、今週の課題、これからの重要日程がわかります。各科目の評価の時期も Handbook のとおりに並べています。",
        "期末計算機に点数を入れた科目は、ここまでの点数と、H1 を取るのに期末で何点必要かがそのまま出ます。学期の重要日程をスマホのカレンダーに追加することもできます。",
        "さらに、サイトをスマホのホーム画面に追加して、ワンタップで開けるようになりました。",
      ],
      ko: [
        "새 ‘이번 학기’ 페이지에서 지금 몇 주차인지, 이번 주에 낼 과제, 다가오는 주요 일정을 볼 수 있어요. 과목별 평가 시기도 Handbook대로 정리했어요.",
        "기말 계산기에 점수를 넣은 과목은 지금까지의 점수와 H1을 받으려면 기말에 몇 점이 필요한지 바로 보여 줘요. 학기 주요 일정을 휴대폰 캘린더에 추가할 수도 있어요.",
        "그리고 이제 사이트를 휴대폰 홈 화면에 추가해 한 번에 열 수 있어요.",
      ],
      vi: [
        "Trang Học kỳ này mới cho bạn biết đang là tuần mấy, tuần này cần nộp gì và các mốc quan trọng sắp tới, kèm thời gian đánh giá của từng môn theo Handbook.",
        "Với những môn bạn đã nhập điểm vào máy tính điểm cuối kỳ, trang hiện luôn điểm hiện có và điểm thi cuối kỳ cần để đạt H1. Bạn cũng có thể thêm các mốc quan trọng của học kỳ vào lịch điện thoại.",
        "Ngoài ra, giờ bạn có thể thêm trang vào màn hình chính điện thoại và mở bằng một chạm.",
      ],
      ms: [
        "Halaman Semester ini yang baharu memberitahu minggu ke berapa sekarang, apa yang perlu dihantar minggu ini dan tarikh penting yang akan tiba, dengan masa penilaian setiap subjek seperti dalam Handbook.",
        "Untuk subjek yang markahnya sudah anda isi dalam kalkulator markah akhir, ia terus menunjukkan markah setakat ini dan markah peperiksaan akhir yang perlu untuk H1. Anda juga boleh menambah tarikh penting semester ke kalendar telefon.",
        "Dan kini anda boleh menambah laman ini ke skrin utama telefon dan membukanya dengan satu ketikan.",
      ],
      id: [
        "Halaman Semester ini yang baru memberi tahu sekarang minggu ke berapa, apa yang harus dikumpulkan minggu ini, dan tanggal penting berikutnya, dengan waktu penilaian tiap mata kuliah sesuai Handbook.",
        "Untuk mata kuliah yang nilainya sudah kamu isi di kalkulator nilai akhir, halaman ini langsung menampilkan nilaimu sejauh ini dan nilai ujian akhir yang dibutuhkan untuk H1. Kamu juga bisa menambahkan tanggal penting semester ke kalender ponsel.",
        "Selain itu, sekarang situs ini bisa ditambahkan ke layar utama ponsel dan dibuka dengan sekali ketuk.",
      ],
      hi: [
        "नया ‘यह सेमेस्टर’ पेज बताता है कि कौन-सा हफ़्ता चल रहा है, इस हफ़्ते क्या जमा करना है और आगे कौन-सी ज़रूरी तारीख़ें हैं, साथ में हर विषय के असेसमेंट का समय Handbook के अनुसार।",
        "जिन विषयों के अंक आपने फ़ाइनल मार्क कैलकुलेटर में भरे हैं, उनके लिए यहीं दिखता है कि अब तक कितने अंक हैं और H1 के लिए फ़ाइनल में कितने चाहिए। सेमेस्टर की ज़रूरी तारीख़ें फ़ोन के कैलेंडर में भी जोड़ सकते हैं।",
        "और अब आप साइट को फ़ोन की होम स्क्रीन पर जोड़कर एक टैप में खोल सकते हैं।",
      ],
    },
  },
  {
    date: '2026-11-14',
    title: {
      en: "Version 1.0.0 Released",
      'zh-CN': "1.0.0 正式版上线",
      'zh-TW': "1.0.0 正式版上線",
      ja: "バージョン 1.0.0 を公開しました",
      ko: "1.0.0 버전 공개",
      vi: "Đã ra bản 1.0.0",
      ms: "Versi 1.0.0 dilancarkan",
      id: "Versi 1.0.0 sudah rilis",
      hi: "वर्ज़न 1.0.0 जारी",
    },
    body: {
      en: [
        "Version 1.0.0 is finally live! The website has been checked against the 2027 Handbook. This update includes UI changes and incorporates all the new features you requested. Thank you again for your comments; please continue to let me know if you have any feedback.",
        "I will continue to update and read your comments to ensure the website gets better and better!",
      ],
      'zh-CN': [
        "1.0.0 终于上线了！网站已经按 2027 年 Handbook 核对过。这次更新改了界面，也加进了大家提的所有新功能。再次谢谢大家的留言，有任何意见请继续告诉我。",
        "我会继续更新，也会一直看大家的留言，让网站越来越好！",
      ],
      'zh-TW': [
        "1.0.0 終於上線了！網站已經依 2027 年 Handbook 核對過。這次更新改了介面，也加進了大家提的所有新功能。再次謝謝大家的留言，有任何意見請繼續告訴我。",
        "我會繼續更新，也會一直看大家的留言，讓網站越來越好！",
      ],
      ja: [
        "1.0.0 をついに公開しました！サイトは 2027 年の Handbook と照合済みです。今回の更新では画面を新しくし、皆さんからいただいた新機能もすべて入れました。たくさんのコメントをありがとうございます。ご意見があれば、これからも教えてください。",
        "これからも更新を続け、コメントも読み続けて、サイトをもっと良くしていきます！",
      ],
      ko: [
        "드디어 1.0.0을 공개했습니다! 사이트는 2027년 Handbook과 대조했습니다. 이번 업데이트에서 화면을 바꾸고, 요청해 주신 새 기능도 모두 넣었습니다. 의견 다시 한번 감사드리고, 의견이 있으면 계속 알려 주세요.",
        "앞으로도 계속 업데이트하고 댓글을 읽으면서 사이트를 더 좋게 만들겠습니다!",
      ],
      vi: [
        "Bản 1.0.0 cuối cùng đã lên! Trang đã được đối chiếu với Handbook 2027. Bản cập nhật này đổi giao diện và có tất cả các tính năng mới các bạn đề xuất. Cảm ơn các bạn một lần nữa vì những góp ý; có ý kiến gì cứ tiếp tục nói với mình nhé.",
        "Mình sẽ tiếp tục cập nhật và đọc góp ý của các bạn để trang ngày càng tốt hơn!",
      ],
      ms: [
        "Versi 1.0.0 akhirnya dilancarkan! Laman ini telah disemak dengan Handbook 2027. Kemas kini ini mengubah antara muka dan memasukkan semua ciri baharu yang anda minta. Terima kasih sekali lagi atas komen anda; teruskan memberitahu saya jika ada maklum balas.",
        "Saya akan terus mengemas kini dan membaca komen anda supaya laman ini semakin baik!",
      ],
      id: [
        "Versi 1.0.0 akhirnya rilis! Situs ini sudah dicek dengan Handbook 2027. Pembaruan ini mengubah tampilan dan memasukkan semua fitur baru yang kalian minta. Terima kasih lagi atas komentarnya; kalau ada masukan, terus kabari saya ya.",
        "Saya akan terus memperbarui dan membaca komentar kalian supaya situs ini makin bagus!",
      ],
      hi: [
        "वर्ज़न 1.0.0 आख़िरकार लाइव है! वेबसाइट को 2027 Handbook से मिलाया गया है। इस अपडेट में इंटरफ़ेस बदला गया है और आपके माँगे सभी नए फ़ीचर जोड़े गए हैं। आपकी टिप्पणियों के लिए फिर से धन्यवाद; कोई सुझाव हो तो बताते रहिए।",
        "मैं वेबसाइट को अपडेट करता रहूँगा और आपकी टिप्पणियाँ पढ़ता रहूँगा, ताकि यह और बेहतर होती जाए!",
      ],
    },
  },
  {
    date: '2026-11-05',
    title: {
      en: "Thank you for your feedback: 1.0.0 is out by the end of November",
      'zh-CN': "谢谢大家的意见：1.0.0 正式版 11 月底上线",
      'zh-TW': "謝謝大家的意見：1.0.0 正式版 11 月底上線",
      ja: "ご意見ありがとうございます：1.0.0 正式版は 11 月末までに公開",
      ko: "의견 감사합니다: 1.0.0 정식판은 11월 말까지 공개",
      vi: "Cảm ơn góp ý của các bạn: bản 1.0.0 ra trước cuối tháng 11",
      ms: "Terima kasih atas maklum balas anda: 1.0.0 keluar sebelum hujung November",
      id: "Terima kasih atas masukanmu: 1.0.0 rilis sebelum akhir November",
      hi: "आपके सुझावों के लिए धन्यवाद: 1.0.0 नवंबर के अंत तक",
    },
    body: {
      en: [
        "Thank you to everyone who left comments and ideas. The new features you asked for are all going into 1.0.0, which will be out by the end of November.",
        "The site is now on 0.9.2, the last 0.9 version. The 0.9 versions fixed many of the problems you reported: subject details, planning, how hard a subject is, and the suggestions. There have been so many comments that the next changes will all come with 1.0.0.",
        "I was amazed and touched to see so many of you write in to help make the site better. Thank you so much for your support. I made this site so students can get full, useful information even when information is hard to come by, instead of being misled and losing time and money.",
      ],
      'zh-CN': [
        "非常感谢这么多同学留言、提意见。最近我把大家提到的新功能都做进了 1.0.0，正式版会在 11 月底前上线。",
        "现在的版本是 0.9.2，也是 0.9 的最后一版。0.9 版本已经修好了很多同学提到的问题：课程信息、排课、课的难度判断和推荐算法等。因为意见实在太多，之后的改动都会和 1.0.0 一起上线。",
        "看到这么多同学主动提意见、帮忙把网站做得更好，我真的又惊喜又感动，谢谢大家的支持。我做这个网站，是希望大家在信息不对等的情况下，也能尽量拿到全面、有用的信息，不被骗，不白白浪费时间和金钱。",
      ],
      'zh-TW': [
        "非常感謝這麼多同學留言、提意見。最近我把大家提到的新功能都做進了 1.0.0，正式版會在 11 月底前上線。",
        "現在的版本是 0.9.2，也是 0.9 的最後一版。0.9 版本已經修好了很多同學提到的問題：課程資訊、排課、課的難度判斷和推薦演算法等。因為意見實在太多，之後的改動都會和 1.0.0 一起上線。",
        "看到這麼多同學主動提意見、幫忙把網站做得更好，我真的又驚喜又感動，謝謝大家的支持。我做這個網站，是希望大家在資訊不對等的情況下，也能盡量拿到全面、有用的資訊，不被騙，不白白浪費時間和金錢。",
      ],
      ja: [
        "たくさんのコメントやご意見をありがとうございます。いただいた新機能のアイデアはすべて 1.0.0 に入れていて、正式版は 11 月末までに公開します。",
        "現在のバージョンは 0.9 の最終版、0.9.2 です。0.9 では、科目情報、履修プラン、難しさの判定、おすすめのしくみなど、多くの方から指摘された問題を直しました。ご意見がとても多いため、今後の変更はすべて 1.0.0 と一緒に公開します。",
        "こんなに多くの方がサイトを良くするために意見を送ってくださって、本当にうれしく、感激しています。応援ありがとうございます。このサイトは、情報の差がある中でも、だまされたり時間やお金を無駄にしたりせず、必要な情報をできるだけ手に入れられるようにと思って作りました。",
      ],
      ko: [
        "많은 분들이 댓글과 의견을 남겨 주셔서 정말 감사합니다. 말씀해 주신 새 기능은 모두 1.0.0에 넣고 있고, 정식판은 11월 말까지 공개합니다.",
        "지금 버전은 0.9의 마지막인 0.9.2입니다. 0.9 버전에서 과목 정보, 수강 계획, 과목 난이도 판단, 추천 방식 등 많은 분이 알려 주신 문제를 고쳤습니다. 의견이 너무 많아서 앞으로의 변경은 모두 1.0.0과 함께 공개합니다.",
        "이렇게 많은 분이 사이트를 더 좋게 만들려고 의견을 보내 주셔서 정말 놀랍고 감동했습니다. 응원해 주셔서 감사합니다. 정보가 부족한 상황에서도 속거나 시간과 돈을 낭비하지 않고, 필요한 정보를 최대한 얻을 수 있도록 이 사이트를 만들었습니다.",
      ],
      vi: [
        "Cảm ơn rất nhiều bạn đã để lại bình luận và góp ý. Các tính năng mới các bạn đề xuất đều đang được đưa vào 1.0.0, bản chính thức sẽ ra trước cuối tháng 11.",
        "Trang hiện ở bản 0.9.2, bản cuối cùng của 0.9. Các bản 0.9 đã sửa nhiều lỗi các bạn báo: thông tin môn học, xếp kế hoạch, đánh giá độ khó và cách gợi ý môn. Vì góp ý quá nhiều nên các thay đổi tiếp theo sẽ ra cùng bản 1.0.0.",
        "Mình thật sự bất ngờ và xúc động khi thấy rất nhiều bạn gửi góp ý để giúp trang tốt hơn. Cảm ơn các bạn rất nhiều vì đã ủng hộ. Mình làm trang này để sinh viên, kể cả khi thiếu thông tin, vẫn có được thông tin đầy đủ và hữu ích, không bị lừa và không mất thời gian, tiền bạc vô ích.",
      ],
      ms: [
        "Terima kasih kepada semua yang meninggalkan komen dan cadangan. Ciri baharu yang anda minta semuanya dimasukkan ke dalam 1.0.0, yang akan keluar sebelum hujung November.",
        "Laman kini di versi 0.9.2, versi 0.9 yang terakhir. Versi 0.9 telah membetulkan banyak masalah yang dilaporkan: maklumat subjek, perancangan, tahap kesukaran subjek dan cadangan. Komen terlalu banyak, jadi perubahan seterusnya akan keluar bersama 1.0.0.",
        "Saya sangat terharu melihat begitu ramai yang menghantar cadangan untuk membantu menambah baik laman ini. Terima kasih banyak atas sokongan anda. Saya membina laman ini supaya pelajar boleh mendapat maklumat yang lengkap dan berguna walaupun maklumat tidak seimbang, tanpa tertipu atau rugi masa dan wang.",
      ],
      id: [
        "Terima kasih untuk semua yang meninggalkan komentar dan masukan. Fitur baru yang kalian minta sedang dimasukkan ke 1.0.0, versi resminya rilis sebelum akhir November.",
        "Situs sekarang di versi 0.9.2, versi 0.9 terakhir. Versi 0.9 sudah memperbaiki banyak masalah yang kalian laporkan: info mata kuliah, penyusunan rencana, tingkat kesulitan mata kuliah, dan cara rekomendasinya. Karena masukannya sangat banyak, perubahan berikutnya akan rilis bersama 1.0.0.",
        "Saya benar-benar terkejut sekaligus terharu melihat begitu banyak yang mengirim masukan untuk membantu membuat situs ini lebih baik. Terima kasih banyak atas dukungannya. Saya membuat situs ini supaya mahasiswa tetap bisa mendapat informasi yang lengkap dan berguna meski informasinya timpang, tanpa tertipu atau buang waktu dan uang.",
      ],
      hi: [
        "इतने सारे कमेंट और सुझाव देने वाले हर व्यक्ति का धन्यवाद। आपने जो नई सुविधाएँ माँगी थीं, वे सब 1.0.0 में जा रही हैं, जो नवंबर के अंत तक आएगा।",
        "साइट अभी 0.9.2 पर है, जो 0.9 का आखिरी वर्ज़न है। 0.9 वर्ज़न में आपकी बताई कई दिक्कतें ठीक हुईं: विषयों की जानकारी, प्लान बनाना, विषय कितना कठिन है, और सुझाव। सुझाव इतने ज़्यादा हैं कि आगे के सारे बदलाव 1.0.0 के साथ आएँगे।",
        "साइट को बेहतर बनाने के लिए इतने सारे लोगों ने सुझाव भेजे, यह देखकर मैं सच में हैरान और भावुक हूँ। आपके साथ के लिए बहुत-बहुत धन्यवाद। मैंने यह साइट इसलिए बनाई कि जानकारी कम होने पर भी छात्र पूरी और काम की जानकारी पा सकें, गुमराह न हों और समय-पैसा न गँवाएँ।",
      ],
    },
    closing: {
      en: "Good luck in your exams. I hope you all get great marks!",
      'zh-CN': "祝大家考试都考个好成绩！",
      'zh-TW': "祝大家考試都考個好成績！",
      ja: "試験、みなさんがいい点を取れますように！",
      ko: "시험에서 모두 좋은 점수 받으시길 바랍니다!",
      vi: "Chúc các bạn thi thật tốt và được điểm cao!",
      ms: "Semoga semua berjaya dan dapat markah yang baik dalam peperiksaan!",
      id: "Semoga sukses ujiannya dan dapat nilai bagus!",
      hi: "परीक्षा के लिए शुभकामनाएँ, सबके अच्छे अंक आएँ!",
    },
    ps: {
      en: "P.S. The site is completely free and its code is open. Your plans and marks stay in your own browser; the site only receives the feedback and ratings you choose to send, and anonymous visit counts.",
      'zh-CN': "P.S. 这个网站完全免费，代码也完全公开。你的计划、成绩等信息只存在你自己的浏览器里；网站只会收到你主动提交的反馈和评分，以及不记名的访问次数。",
      'zh-TW': "P.S. 這個網站完全免費，程式碼也完全公開。你的計畫、成績等資訊只存在你自己的瀏覽器裡；網站只會收到你主動提交的回饋和評分，以及不記名的造訪次數。",
      ja: "P.S. このサイトは完全に無料で、コードも公開しています。プランや成績はあなたのブラウザの中だけに保存され、サイトに届くのは自分で送ったフィードバックと評価、それに匿名の訪問数だけです。",
      ko: "P.S. 이 사이트는 완전히 무료이고 코드도 공개되어 있습니다. 계획과 성적은 내 브라우저에만 저장되고, 사이트가 받는 것은 직접 보낸 피드백과 평가, 그리고 익명 방문 수뿐입니다.",
      vi: "P.S. Trang hoàn toàn miễn phí và mã nguồn công khai. Kế hoạch và điểm của bạn chỉ lưu trong trình duyệt của bạn; trang chỉ nhận góp ý và đánh giá bạn tự gửi, cùng số lượt truy cập ẩn danh.",
      ms: "P.S. Laman ini percuma sepenuhnya dan kodnya terbuka. Rancangan dan markah anda hanya disimpan dalam pelayar anda sendiri; laman hanya menerima maklum balas dan penilaian yang anda hantar, serta kiraan lawatan tanpa nama.",
      id: "P.S. Situs ini sepenuhnya gratis dan kodenya terbuka. Rencana dan nilaimu hanya tersimpan di browsermu sendiri; situs hanya menerima masukan dan penilaian yang kamu kirim, serta jumlah kunjungan anonim.",
      hi: "P.S. यह साइट पूरी तरह मुफ़्त है और इसका कोड खुला है। आपकी योजनाएँ और अंक सिर्फ़ आपके ब्राउज़र में रहते हैं; साइट को सिर्फ़ वही फ़ीडबैक और रेटिंग मिलती है जो आप भेजते हैं, और गुमनाम विज़िट की गिनती।",
    },
    privacyLink: true,
  },
]
