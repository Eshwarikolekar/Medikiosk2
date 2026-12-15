/**
 * MediKiosk - Patient Intake (Self-Service Kiosk) Controller
 * High-Usability, Natural Touchscreen Interface for Patients & Relatives
 * Supports strictly 3 languages: English, Hindi (हिन्दी), and Marathi (मराठी)
 */
const KioskController = {
  currentStep: 1,
  mode: 'SELF_KIOSK',
  language: 'en', // 'en', 'hi', or 'mr'
  patientData: null,
  encounterData: null,
  preferredDept: 'General Medicine',
  conversationHistory: [],
  speechRecognition: null,
  isRecording: false,

  translations: {
    en: {
      welcome: "Welcome to MediKiosk",
      welcomeSub: "Fast, easy OPD check-in in a few simple steps",
      newPatient: "New Patient",
      newPatientDesc: "First time here? Enter your details to get an OPD token.",
      returningPatient: "Returning Patient",
      returningPatientDesc: "Visited before? Enter your MediID or phone number to autofill.",
      startBtn: "Start Check-In &rarr;",
      lookupBtn: "Find My Record &rarr;",
      step1: "Start",
      step2: "Your Details",
      step3: "Health Issue",
      step4: "Questions",
      step5: "Reports",
      step6: "Token",
      nameLabel: "Full Name",
      namePlaceholder: "Enter patient's full name",
      ageLabel: "Age (Years)",
      genderLabel: "Gender",
      phoneLabel: "Mobile Phone Number",
      deptLabel: "Which doctor do you need?",
      deptHint: "Tap the department closest to your health issue:",
      complaintLabel: "What brings you in today?",
      complaintHint: "Briefly describe your health problem (for example: fever, cough, chest pain, knee pain).",
      complaintPlaceholder: "Type your symptoms here or tap the mic to speak...",
      voiceHint: "Tip: Tap the microphone icon to speak in English, Hindi, or Marathi",
      quickSelection: "Or tap a common symptom:",
      nextBtn: "Continue &rarr;",
      startAiInterviewBtn: "Next: Quick Questions &rarr;",
      backBtn: "&larr; Back",
      aiIntakeTitle: "Quick Health Questions",
      aiIntakeSub: "Answer a few short questions so your doctor knows what is going on.",
      typeAnswerHint: "Type your answer or tap a quick option above...",
      sendBtn: "Send",
      uploadTitle: "Upload Reports or Photos (Optional)",
      uploadSub: "Have a past lab report, prescription, or injury photo? Add it here, or skip to get your token.",
      finishBtn: "Get My OPD Token &rarr;",
      successTitle: "You're Checked In!",
      tokenIssued: "Your OPD token is ready. Please wait in the OPD area until your number is called.",
      printSlip: "Print Token Slip (PDF)",
      downloadPdf: "Download Visit Summary (PDF)",
      finishReturnBtn: "Done — Next Patient",
      // Assisted Desk Keys
      assistedTitle: "Staff Check-In Desk",
      assistedSub: "Quick registration and vitals form for receptionists and nurses.",
      quickLookupHint: "Search returning patient by Mobile Number or MediID (e.g. MK-2026-104928)...",
      attendantLabel: "Accompanying Relative / Attendant",
      relationLabel: "Relation",
      priorityLabel: "Urgency Level",
      vitalsTitle: "Vitals Check",
      bpLabel: "BP (mmHg)",
      pulseLabel: "Pulse (bpm)",
      spo2Label: "SpO2 (%)",
      tempLabel: "Temp (°F)",
      sugarLabel: "Sugar (mg/dL)",
      weightLabel: "Weight (kg)",
      registerAndPrintBtn: "Save & Issue OPD Token &rarr;",
      // Departments
      deptGeneral: "General Medicine",
      deptOrtho: "Orthopedics (Bones & Joints)",
      deptCardio: "Cardiology (Heart)",
      deptPeds: "Pediatrics (Child Health)",
      deptEnt: "ENT (Ear, Nose, Throat)",
      // Genders
      male: "Male",
      female: "Female",
      other: "Other"
    },
    hi: {
      welcome: "मेडीकियोस्क (MediKiosk) में आपका स्वागत है",
      welcomeSub: "सरल ओपीडी पंजीकरण एवं स्मार्ट एआई डॉक्टरी पूछताछ प्रणाली",
      newPatient: "नया मरीज पंजीकरण",
      newPatientDesc: "पहली बार आए हैं तो ओपीडी टोकन प्राप्त करने के लिए यहां स्पर्श करें।",
      returningPatient: "पुराना मरीज खोजें (MediID / फोन)",
      returningPatientDesc: "अपना MediID या मोबाइल नंबर दर्ज करें और पिछला रिकॉर्ड प्राप्त करें।",
      startBtn: "पंजीकरण शुरू करें &rarr;",
      lookupBtn: "रिकॉर्ड खोजें &rarr;",
      step1: "पहचान",
      step2: "विवरण",
      step3: "लक्षण",
      step4: "एआई पूछताछ",
      step5: "जांच रिपोर्ट",
      step6: "टोकन पर्ची",
      nameLabel: "मरीज का पूरा नाम",
      namePlaceholder: "मरीज का पूरा नाम दर्ज करें",
      ageLabel: "आयु (वर्ष)",
      genderLabel: "लिंग",
      phoneLabel: "मोबाइल नंबर",
      deptLabel: "ओपीडी विभाग चुनें",
      deptHint: "अपनी बीमारी के अनुसार संबंधित डॉक्टर विभाग चुनें:",
      complaintLabel: "मुख्य बीमारी / लक्षण (Chief Complaint)",
      complaintHint: "अपनी मुख्य समस्या बताएं (उदा: सीने में तेज दर्द, 5 दिन से तेज बुखार, घुटने में सूजन)",
      complaintPlaceholder: "अपनी समस्या यहां लिखें या बोलने के लिए माइक दबाएं...",
      voiceHint: "हिन्दी, मराठी या अंग्रेजी में बोलने के लिए माइक दबाएं",
      quickSelection: "सामान्य लक्षण (एक स्पर्श से चुनें):",
      nextBtn: "आगे बढ़ें &rarr;",
      startAiInterviewBtn: "एआई क्लिनिकल पूछताछ शुरू करें &rarr;",
      backBtn: "&larr; पीछे जाएं",
      aiIntakeTitle: "मेडीकियोस्क एआई स्वास्थ्य पूछताछ",
      aiIntakeSub: "डॉक्टर के लिए संपूर्ण केस नोट तैयार करने हेतु कृपया कुछ सरल प्रश्नों के उत्तर दें।",
      typeAnswerHint: "अपना उत्तर टाइप करें या नीचे दिए विकल्प चुनें...",
      sendBtn: "भेजें",
      uploadTitle: "जांच रिपोर्ट एवं पर्ची (वैकल्पिक)",
      uploadSub: "अपनी पुरानी लैब रिपोर्ट, डॉक्टर की पर्ची या चोट का फोटो जोड़ें (यदि उपलब्ध हो)",
      finishBtn: "ओपीडी टोकन एवं पर्ची प्राप्त करें &rarr;",
      successTitle: "पंजीकरण सफल हुआ!",
      tokenIssued: "आपका ओपीडी टोकन और डॉक्टर केस नोट सफलतापूर्वक तैयार हो चुका है।",
      printSlip: "टोकन पर्ची प्रिंट करें (Thermal Slip)",
      downloadPdf: "डॉक्टर क्लिनिकल समरी डाउनलोड करें (PDF)",
      finishReturnBtn: "पूर्ण करें और मुख्य स्क्रीन पर लौटें",
      // Assisted Desk Keys
      assistedTitle: "सहायक ओपीडी पंजीकरण एवं ट्रायज डेस्क",
      assistedSub: "वरिष्ठ, अशक्त या आपातकालीन मरीजों हेतु त्वरित काउंटर पंजीकरण एवं वाइटल्स ट्रायज।",
      quickLookupHint: "पुराने मरीज का मोबाइल नंबर या MediID दर्ज करके खोजें...",
      attendantLabel: "साथ आए रिश्तेदार / तीमारदार का नाम",
      relationLabel: "मरीज से संबंध",
      priorityLabel: "प्राथमिकता स्तर (Triage Priority)",
      vitalsTitle: "वाइटल्स एवं ट्रायज जांच",
      bpLabel: "रक्तचाप / BP (mmHg)",
      pulseLabel: "नाड़ी / Pulse (bpm)",
      spo2Label: "ऑक्सीजन / SpO2 (%)",
      tempLabel: "तापमान / Temp (°F)",
      sugarLabel: "शुगर / Sugar (mg/dL)",
      weightLabel: "वजन / Weight (kg)",
      registerAndPrintBtn: "मरीज पंजीकृत करें एवं ओपीडी टोकन पर्ची जारी करें &rarr;",
      // Departments
      deptGeneral: "जनरल मेडिसिन (सामान्य रोग)",
      deptOrtho: "हड्डी व जोड़ रोग (Orthopedics)",
      deptCardio: "हृदय रोग (Cardiology)",
      deptPeds: "बाल रोग (Pediatrics)",
      deptEnt: "कान, नाक, गला (ENT)",
      // Genders
      male: "पुरुष",
      female: "महिला",
      other: "अन्य"
    },
    mr: {
      welcome: "मेडीकियोस्क (MediKiosk) मध्ये आपले स्वागत आहे",
      welcomeSub: "सुलभ ओपीडी नोंदणी आणि स्मार्ट एआई डॉक्टरी विचारपूस प्रणाली",
      newPatient: "नवीन रुग्ण नोंदणी",
      newPatientDesc: "पहिल्यांदा आला असाल तर नवीन ओपीडी टोकन मिळवण्यासाठी येथे स्पर्श करा.",
      returningPatient: "जुना रुग्ण शोध (MediID / फोन)",
      returningPatientDesc: "पूर्वी नोंदणी झाली असल्यास MediID किंवा मोबाईल नंबर टाकून माहिती मिळवा.",
      startBtn: "नोंदणी सुरू करा &rarr;",
      lookupBtn: "माहिती शोधा &rarr;",
      step1: "ओळख",
      step2: "माहिती",
      step3: "लक्षणे",
      step4: "एआय विचारपूस",
      step5: "तपासणी अहवाल",
      step6: "टोकन पावती",
      nameLabel: "रुग्णाचे संपूर्ण नाव",
      namePlaceholder: "रुग्णाचे नाव येथे लिहा",
      ageLabel: "वय (वर्षे)",
      genderLabel: "लिंग",
      phoneLabel: "मोबाईल क्रमांक",
      deptLabel: "तपासणी विभाग (OPD)",
      deptHint: "आपल्या त्रासाला अनुकूल विभाग निवडा:",
      complaintLabel: "तुम्हाला काय त्रास होतोय? (मुख्य लक्षणे)",
      complaintHint: "आपला त्रास स्पष्ट सांगा (उदा. ताप, खोकला, पोटदुखी, छातीत दुखणे, गुडघेदुखी)",
      complaintPlaceholder: "आपला त्रास येथे लिहा किंवा बोलण्यासाठी माईकवर दाबा...",
      voiceHint: "मराठी, हिन्दी किंवा इंग्रजीमध्ये बोलण्यासाठी माईक दाबा",
      quickSelection: "नेहमीचे त्रास (एका स्पर्शात निवडा):",
      nextBtn: "पुढे जा &rarr;",
      startAiInterviewBtn: "एआय डॉक्टरी विचारपूस सुरू करा &rarr;",
      backBtn: "&larr; मागे या",
      aiIntakeTitle: "एआय आरोग्य सहाय्यक (MediKiosk AI)",
      aiIntakeSub: "डॉक्टरांना संपूर्ण माहिती मिळावी म्हणून कृपया खालील सोप्या प्रश्नांची उत्तरे द्या.",
      typeAnswerHint: "येथे उत्तर लिहा किंवा खालील पर्याय निवडा...",
      sendBtn: "पाठवा",
      uploadTitle: "जुनी कागदपत्रे / तपासणी अहवाल (ऐच्छिक)",
      uploadSub: "मागील वैद्यकीय चाचणी अहवाल, गोळ्यांची चिठ्ठी किंवा जखमेचा फोटो जोडू शकता.",
      finishBtn: "ओपीडी टोकन आणि पावती मिळवा &rarr;",
      successTitle: "नोंदणी यशस्वी झाली!",
      tokenIssued: "तुमचा ओपीडी टोकन क्रमांक आणि डॉक्टर केस समरी तयार झाली आहे.",
      printSlip: "थर्मल पावती प्रिंट करा (PDF)",
      downloadPdf: "डॉक्टर क्लिनिकल समरी डाउनलोड करा (PDF)",
      finishReturnBtn: "पूर्ण झाले - सुरुवातीच्या स्क्रीनवर जा",
      // Assisted Desk Keys
      assistedTitle: "कर्मचारी सहाय्यित ओपीडी नोंदणी व ट्रायज काउंटर",
      assistedSub: "ज्येष्ठ नागरिक, अशक्त व तातडीच्या रुग्णांसाठी त्वरित काउंटर नोंदणी व ट्रायज सेवा.",
      quickLookupHint: "जुन्या रुग्णाचा मोबाईल नंबर किंवा MediID टाकून माहिती शोधा...",
      attendantLabel: "सोबत आलेल्या नातेवाईकाचे नाव",
      relationLabel: "रुग्णाशी नाते",
      priorityLabel: "उपचाराची निकड (Triage Priority)",
      vitalsTitle: "शारीरिक तपासणी (वाइटल्स) व ट्रायज",
      bpLabel: "रक्तदाब / BP (mmHg)",
      pulseLabel: "नाडीचे ठोके (Pulse)",
      spo2Label: "ऑक्सिजन / SpO2 (%)",
      tempLabel: "तापमान / Temp (°F)",
      sugarLabel: "रक्तातील साखर (Sugar)",
      weightLabel: "वजन / Weight (kg)",
      registerAndPrintBtn: "रुग्ण नोंदणी करा आणि ओपीडी टोकन पावती काढा &rarr;",
      // Departments
      deptGeneral: "सामान्य तपासणी (General Medicine)",
      deptOrtho: "हाडांचे व सांध्यांचे डॉक्टर (Orthopedics)",
      deptCardio: "हृदयाचे डॉक्टर (Cardiology)",
      deptPeds: "लहान मुलांचे डॉक्टर (Pediatrics)",
      deptEnt: "कान-नाक-घसा तज्ज्ञ (ENT)",
      // Genders
      male: "पुरुष",
      female: "स्त्री",
      other: "इतर"
    }
  },

  symptomsByDept: {
    'General Medicine': {
      en: [
        { text: "High fever and continuous productive cough for 5 days", label: "🌡️ Fever & Cough" },
        { text: "Severe abdominal pain, nausea and vomiting since yesterday", label: "🤢 Stomach Pain & Vomiting" },
        { text: "Severe throbbing headache, blurred vision and dizziness", label: "🤕 Headache & Dizziness" },
        { text: "Generalized body ache, chills and extreme weakness", label: "🥱 Body Ache & Weakness" },
        { text: "Loose motions and dehydration since yesterday", label: "💧 Loose Motions" },
        { text: "Accidental wound, bleeding and physical injury", label: "🩹 Injury / Wound" }
      ],
      hi: [
        { text: "5 दिनों से तेज बुखार, बदन दर्द और लगातार खांसी", label: "🌡️ तेज बुखार व खांसी" },
        { text: "पेट में तेज दर्द, मरोड़ और उल्टी की समस्या", label: "🤢 पेट दर्द व उल्टी" },
        { text: "तेज सिरदर्द, चक्कर आना और कमजोरी महसूस होना", label: "🤕 सिरदर्द व चक्कर" },
        { text: "पूरे शरीर में दर्द, ठंड लगना और अत्यधिक थकान", label: "🥱 बदन दर्द व कमजोरी" },
        { text: "दस्त और पानी की कमी की समस्या", label: "💧 दस्त / कमजोरी" },
        { text: "चोट लगना, घाव से खून बहना या गिरने से दर्द", label: "🩹 चोट / घाव" }
      ],
      mr: [
        { text: "गेल्या ५ दिवसांपासून तीव्र ताप, अंगदुखी आणि सततचा खोकला", label: "🌡️ ताप आणि खोकला" },
        { text: "पोटात तीव्र मुरडा, पोटदुखी आणि उलट्यांचा त्रास", label: "🤢 पोटदुखी व उलट्या" },
        { text: "तीव्र डोकेदुखी, चक्कर येणे आणि अशक्तपणा", label: "🤕 डोकेदुखी व चक्कर" },
        { text: "संपूर्ण अंगदुखी, थंडी वाजणे आणि खूप थकवा", label: "🥱 अंगदुखी व थकवा" },
        { text: "जुलाब आणि अशक्तपणा जाणवणे", label: "💧 जुलाब" },
        { text: "पडल्यामुळे झालेली दुखापत, जखम आणि रक्तस्त्राव", label: "🩹 जखम / मार लागणे" }
      ]
    },
    'Orthopedics': {
      en: [
        { text: "Right knee pain, swelling and difficulty walking after a fall", label: "🦴 Knee / Joint Pain" },
        { text: "Severe lower back pain radiating to legs", label: "🪑 Back / Spine Pain" },
        { text: "Suspected fracture, severe swelling and inability to move limb", label: "🩻 Fracture / Sprain" },
        { text: "Shoulder pain and stiffness with restricted arm movement", label: "💪 Shoulder / Arm Pain" },
        { text: "Swollen ankle after twisting foot while walking", label: "🦶 Ankle Twist / Swelling" },
        { text: "Neck pain and stiffness for several days", label: "🦒 Neck Stiffness" }
      ],
      hi: [
        { text: "घुटनों में तेज दर्द, सूजन और चलने में अत्यधिक परेशानी", label: "🦴 घुटनों व जोड़ों का दर्द" },
        { text: "कमर के निचले हिस्से में तेज दर्द और अकड़न", label: "🪑 कमर व पीठ दर्द" },
        { text: "गिरने से हड्डी में चोट या मोच और सूजन", label: "🩻 फ्रैक्चर / मोच" },
        { text: "कंधे में दर्द और हाथ उठाने में तकलीफ", label: "💪 कंधे व हाथ का दर्द" },
        { text: "पैर मुड़ने से टखने में सूजन और दर्द", label: "🦶 टखने में मोच" },
        { text: "गर्दन में दर्द और जकड़न", label: "🦒 गर्दन दर्द" }
      ],
      mr: [
        { text: "गुडघ्यात प्रचंड सूज, सांधेदुखी आणि आधाराशिवाय चालता न येणे", label: "🦴 गुडघेदुखी / सांधेदुखी" },
        { text: "कंबर व पाठीत तीव्र दुखणे आणि ताठरपणा", label: "🪑 कंबर व पाठदुखी" },
        { text: "पडल्यामुळे हाडाला मार, फ्रॅक्चर किंवा लचक", label: "🩻 फ्रॅक्चर / लचक" },
        { text: "खांद्यात दुखणे आणि हात वर करता न येणे", label: "💪 खांदा व हात दुखणे" },
        { text: "पाय मुरगळल्यामुळे घोट्यावर सूज आणि वेदना", label: "🦶 घोटा मुरगळणे" },
        { text: "मानेत दुखणे आणि मान फिरवण्यास त्रास", label: "🦒 मानदुखी" }
      ]
    },
    'Cardiology': {
      en: [
        { text: "Severe chest pain radiating to left arm with sweating", label: "💔 Chest Pain (Urgent)" },
        { text: "Shortness of breath, wheezing and tightness in chest", label: "🫁 Breathing Trouble" },
        { text: "Fast, pounding or irregular heartbeat (palpitations)", label: "💓 Fast / Irregular Heartbeat" },
        { text: "Sudden dizziness, lightheadedness or fainting spell", label: "😵 Dizziness / Fainting" },
        { text: "Very high blood pressure reading with headache", label: "🩺 High BP Check" },
        { text: "Swelling in both feet and ankles with fatigue", label: "🦶 Swollen Feet / Fatigue" }
      ],
      hi: [
        { text: "सीने में तेज दर्द, पसीना और बाएं हाथ में खिंचाव महसूस होना", label: "💔 सीने में दर्द (आपातकालीन)" },
        { text: "सांस लेने में भारी तकलीफ और घबराहट", label: "🫁 सांस फूलना" },
        { text: "दिल की धड़कन तेज या अनियमित होना", label: "💓 तेज धड़कन" },
        { text: "अचानक चक्कर आना या बेहोशी जैसा लगना", label: "😵 चक्कर / बेहोशी" },
        { text: "ब्लड प्रेशर बहुत बढ़ा हुआ और सिर भारी लगना", label: "🩺 हाई बीपी" },
        { text: "पैरों में सूजन और थोड़ी दूर चलने पर थकान", label: "🦶 पैरों में सूजन" }
      ],
      mr: [
        { text: "छातीत असह्य कळ, डाव्या हातात वेदना आणि भरपूर घाम येत आहे", label: "💔 छातीत दुखणे (तातडीचे)" },
        { text: "श्वास घेण्यास त्रास होणे आणि धाप लागणे", label: "🫁 धाप लागणे / दम" },
        { text: "हृदयाचे ठोके वेगाने किंवा अनियमित पडणे", label: "💓 हृदयाची धडधड" },
        { text: "अचानक चक्कर येणे किंवा डोळ्यांसमोर अंधारी येणे", label: "😵 चक्कर / अंधारी" },
        { text: "रक्तदाब (BP) खूप वाढलेला असणे", label: "🩺 उच्च रक्तदाब (High BP)" },
        { text: "पायांवर सूज येणे आणि चालताना दम लागणे", label: "🦶 पायांवर सूज" }
      ]
    },
    'Pediatrics': {
      en: [
        { text: "Child has high fever and body warmth since last night", label: "🌡️ Child High Fever" },
        { text: "Child has persistent cough, cold and blocked nose", label: "🤧 Cold & Cough" },
        { text: "Child has stomach pain, vomiting and poor appetite", label: "🤢 Stomach Pain / Vomiting" },
        { text: "Frequent watery stools and tiredness in child", label: "💧 Loose Motions" },
        { text: "Skin rash, redness or itching on child's body", label: "🔴 Skin Rash / Allergy" },
        { text: "Child pulling ear, crying and unable to sleep", label: "👂 Ear Pain / Crying" }
      ],
      hi: [
        { text: "बच्चे को कल रात से तेज बुखार है", label: "🌡️ बच्चे को तेज बुखार" },
        { text: "बच्चे को लगातार खांसी, जुकाम और नाक बंद है", label: "🤧 खांसी व जुकाम" },
        { text: "बच्चे को पेट दर्द, उल्टी और भूख कम लग रही है", label: "🤢 पेट दर्द व उल्टी" },
        { text: "बच्चे को बार-बार पतले दस्त और कमजोरी है", label: "💧 दस्त व कमजोरी" },
        { text: "बच्चे के शरीर पर लाल दाने या खुजली है", label: "🔴 त्वचा पर दाने" },
        { text: "बच्चा कान पकड़कर रो रहा है और सो नहीं पा रहा", label: "👂 कान दर्द" }
      ],
      mr: [
        { text: "मुलाला काल रात्रीपासून तीव्र ताप आहे", label: "🌡️ बाळाला / मुलाला ताप" },
        { text: "मुलाला सतत खोकला, सर्दी आणि नाक चोंदणे", label: "🤧 सर्दी व खोकला" },
        { text: "मुलाला पोटदुखी, उलट्या आणि भूक न लागणे", label: "🤢 पोटदुखी व उलट्या" },
        { text: "मुलाला वारंवार पातळ जुलाब आणि अशक्तपणा", label: "💧 जुलाब" },
        { text: "मुलाच्या अंगावर लाल पुरळ किंवा खाज सुटणे", label: "🔴 अंगावर पुरळ" },
        { text: "मूल कान धरून रडत आहे आणि झोपत नाही", label: "👂 कानदुखी" }
      ]
    },
    'ENT': {
      en: [
        { text: "Severe ear pain, itching or fluid discharge from ear", label: "👂 Ear Pain / Discharge" },
        { text: "Sore throat, painful swallowing and swollen tonsils", label: "🗣️ Sore Throat / Tonsils" },
        { text: "Blocked nose, facial sinus pressure and headache", label: "👃 Blocked Nose / Sinus" },
        { text: "Reduced hearing or ringing sound in the ear", label: "🔔 Hearing Issue / Ringing" },
        { text: "Hoarse voice or loss of voice for several days", label: "🎙️ Voice Hoarseness" },
        { text: "Frequent sneezing, runny nose or nosebleed", label: "🤧 Allergy / Nosebleed" }
      ],
      hi: [
        { text: "कान में तेज दर्द, खुजली या पानी/मवाद आना", label: "👂 कान में दर्द / स्राव" },
        { text: "गले में खराश, दर्द और निगलने में तकलीफ", label: "🗣️ गले में दर्द / टॉन्सिल" },
        { text: "नाक बंद रहना, साइनस और माथे में भारीपन", label: "👃 नाक बंद / साइनस" },
        { text: "कान से कम सुनाई देना या सीटी जैसी आवाज आना", label: "🔔 कम सुनाई देना" },
        { text: "कई दिनों से आवाज बैठना या बोलने में तकलीफ", label: "🎙️ आवाज बैठना" },
        { text: "बार-बार छींक आना या नाक से खून आना", label: "🤧 छींक / नकसीर" }
      ],
      mr: [
        { text: "कानात तीव्र दुखणे, खाज किंवा कानातून पाणी येणे", label: "👂 कानदुखी / पाणी येणे" },
        { text: "घशात खवखव, वेदना आणि गिळताना त्रास होणे", label: "🗣️ घसादुखी / टॉन्सिल्स" },
        { text: "नाक चोंदणे, सायनस आणि डोक्यात जडपणा", label: "👃 नाक बंद / सायनस" },
        { text: "कानाने कमी ऐकू येणे किंवा कानात आवाज येणे", label: "🔔 ऐकण्यास त्रास" },
        { text: "काही दिवसांपासून आवाज बसणे", label: "🎙️ आवाज बसणे" },
        { text: "सतत शिंका येणे किंवा नाकातून रक्त येणे", label: "🤧 शिंका / नाकातून रक्त" }
      ]
    }
  },

  init(mode = 'SELF_KIOSK') {
    this.mode = mode;
    this.currentStep = 1;
    this.patientData = null;
    this.encounterData = null;
    this.conversationHistory = [];
    this.preferredDept = 'General Medicine';
    this.resetIntakeUI();
    this.updateLanguageUI();
    this.showStep(1);
    this.setupEventListeners();
    this.initTransliteration();
  },

  resetDocumentUploads() {
    const previewList = document.getElementById('uploaded-docs-list');
    if (previewList) previewList.innerHTML = '';

    const fileInput = document.getElementById('doc-file-input');
    if (fileInput) fileInput.value = '';

    const docTypeSelect = document.getElementById('doc-type-select');
    if (docTypeSelect) docTypeSelect.value = 'LAB_REPORT';
  },

  resetIntakeUI() {
    const regForm = document.getElementById('patient-reg-form');
    if (regForm) regForm.reset();

    const complaintInput = document.getElementById('chief-complaint-input');
    if (complaintInput) complaintInput.value = '';

    const chatMessages = document.getElementById('chat-messages');
    if (chatMessages) chatMessages.innerHTML = '';

    const chatInput = document.getElementById('chat-patient-input');
    if (chatInput) chatInput.value = '';

    const quickPills = document.getElementById('quick-response-pills');
    if (quickPills) quickPills.innerHTML = '';

    const lookupInput = document.getElementById('lookup-query-input');
    if (lookupInput) lookupInput.value = '';

    this.preferredDept = 'General Medicine';
    const regDept = document.getElementById('reg-dept');
    if (regDept) regDept.value = 'General Medicine';

    document.querySelectorAll('.dept-card-select').forEach(card => {
      card.classList.toggle('active', card.getAttribute('data-dept') === 'General Medicine');
    });

    this.resetDocumentUploads();
  },

  setLanguage(lang) {
    if (!['en', 'hi', 'mr'].includes(lang)) lang = 'en';
    this.language = lang;

    // Sync global header selector
    const globalSelect = document.getElementById('global-lang-select');
    if (globalSelect && globalSelect.value !== lang) {
      globalSelect.value = lang;
    }

    // Update active state of on-screen language pill buttons
    document.querySelectorAll('.kiosk-lang-pill').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-lang') === lang);
    });

    this.updateLanguageUI();

    // Re-render symptom pills in active language
    this.renderSymptomPills();

    // Inform StaffAssistedController if present
    if (typeof StaffAssistedController !== 'undefined') {
      StaffAssistedController.setLanguage(lang);
    }
  },

  updateLanguageUI() {
    const t = this.translations[this.language] || this.translations.en;
    document.querySelectorAll('#view-kiosk [data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if (t[key]) el.innerHTML = t[key];
    });
    document.querySelectorAll('#view-kiosk [data-i18n-placeholder]').forEach(el => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (t[key]) el.setAttribute('placeholder', t[key]);
    });

    // Update department labels in dropdown and tiles
    const deptSelect = document.getElementById('reg-dept');
    if (deptSelect) {
      deptSelect.querySelectorAll('option').forEach(opt => {
        const val = opt.value;
        if (val === 'General Medicine') opt.textContent = t.deptGeneral;
        else if (val === 'Orthopedics') opt.textContent = t.deptOrtho;
        else if (val === 'Cardiology') opt.textContent = t.deptCardio;
        else if (val === 'Pediatrics') opt.textContent = t.deptPeds;
        else if (val === 'ENT') opt.textContent = t.deptEnt;
      });
    }

    // Update gender select options
    const genderSelect = document.getElementById('reg-gender');
    if (genderSelect) {
      genderSelect.querySelectorAll('option').forEach(opt => {
        const val = opt.value;
        if (val === 'Male') opt.textContent = t.male;
        else if (val === 'Female') opt.textContent = t.female;
        else if (val === 'Other') opt.textContent = t.other;
      });
    }
  },

  renderSymptomPills() {
    const container = document.getElementById('kiosk-symptom-pills');
    if (!container) return;

    const dept = this.preferredDept || 'General Medicine';
    const deptGroup = this.symptomsByDept[dept] || this.symptomsByDept['General Medicine'];
    const symptoms = deptGroup[this.language] || deptGroup.en;

    const deptBadge = document.getElementById('kiosk-step3-dept-badge');
    if (deptBadge) {
      deptBadge.textContent = dept;
    }

    container.innerHTML = '';
    symptoms.forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quick-pill';
      btn.textContent = item.label;
      btn.onclick = () => {
        const input = document.getElementById('chief-complaint-input');
        if (input) {
          if (!input.value.trim()) {
            input.value = item.text;
          } else if (!input.value.includes(item.text)) {
            input.value = input.value.trim() + ', ' + item.text;
          }
          container.querySelectorAll('.quick-pill').forEach(p => p.classList.remove('active'));
          btn.classList.add('active');
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          input.focus();
        }
      };
      container.appendChild(btn);
    });

    // Also render quick single-word Marathi symptom chips if Marathi or Hindi
    this.renderQuickWordChips();
  },

  renderQuickWordChips() {
    let chipContainer = document.getElementById('marathi-quick-chips-container');
    const input = document.getElementById('chief-complaint-input');
    if (!input) return;

    if (!chipContainer) {
      chipContainer = document.createElement('div');
      chipContainer.id = 'marathi-quick-chips-container';
      chipContainer.style.marginTop = '10px';
      chipContainer.style.padding = '8px 12px';
      chipContainer.style.background = '#f0fdf4';
      chipContainer.style.border = '1px solid #bbf7d0';
      chipContainer.style.borderRadius = 'var(--radius-sm)';
      input.parentNode.insertBefore(chipContainer, input.nextSibling);
    }

    if (this.language === 'mr') {
      chipContainer.style.display = 'block';
      const words = [
        { label: '🌡️ ताप (Fever)', text: 'ताप' },
        { label: '💨 खोकला (Cough)', text: 'खोकला' },
        { label: '💔 छातीत कळ (Chest Pain)', text: 'छातीत कळ' },
        { label: '🤢 पोटदुखी (Stomach Ache)', text: 'पोटदुखी' },
        { label: '🤮 उलटी (Vomiting)', text: 'उलटी' },
        { label: '😵 चक्कर (Dizziness)', text: 'चक्कर' },
        { label: '🦴 गुडघेदुखी (Knee Pain)', text: 'गुडघेदुखी' },
        { label: '🫁 धाप / दम (Breathlessness)', text: 'धाप लागणे' },
        { label: '🤕 डोकेदुखी (Headache)', text: 'डोकेदुखी' },
        { label: '🩹 जखम (Injury)', text: 'जखम' }
      ];
      chipContainer.innerHTML = `
        <div style="font-size: 0.78rem; font-weight: 700; color: #166534; margin-bottom: 6px;">
          🚩 एका स्पर्शात मराठी शब्द जोडा (One-Touch Marathi Words):
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 6px;">
          ${words.map(w => `<button type="button" class="demo-pill-btn" style="background:#fff; border:1px solid #86efac; font-size:0.82rem; padding:4px 10px; cursor:pointer;" data-word="${w.text}">${w.label}</button>`).join('')}
        </div>
      `;
      chipContainer.querySelectorAll('button').forEach(btn => {
        btn.onclick = () => {
          const w = btn.getAttribute('data-word');
          if (input.value.trim()) {
            input.value = input.value.trim() + ' ' + w;
          } else {
            input.value = w;
          }
          btn.style.background = '#dcfce7';
          btn.style.borderColor = '#16a34a';
          setTimeout(() => {
            btn.style.background = '#fff';
            btn.style.borderColor = '#86efac';
          }, 300);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.focus();
        };
      });
    } else if (this.language === 'hi') {
      chipContainer.style.display = 'block';
      const words = [
        { label: '🌡️ तेज बुखार (Fever)', text: 'तेज बुखार' },
        { label: '💨 खांसी (Cough)', text: 'खांसी' },
        { label: '💔 सीने में दर्द (Chest Pain)', text: 'सीने में दर्द' },
        { label: '🤢 पेट दर्द (Stomach Pain)', text: 'पेट दर्द' },
        { label: '🤮 उल्टी (Vomiting)', text: 'उल्टी' },
        { label: '😵 चक्कर (Dizziness)', text: 'चक्कर' },
        { label: '🦴 घुटनों का दर्द (Knee Pain)', text: 'घुटनों का दर्द' },
        { label: '🫁 सांस फूलना (Breathlessness)', text: 'सांस फूलना' },
        { label: '🤕 सिरदर्द (Headache)', text: 'सिरदर्द' }
      ];
      chipContainer.innerHTML = `
        <div style="font-size: 0.78rem; font-weight: 700; color: #166534; margin-bottom: 6px;">
          🇮🇳 एक स्पर्श में हिन्दी शब्द चुनें (One-Touch Hindi Words):
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 6px;">
          ${words.map(w => `<button type="button" class="demo-pill-btn" style="background:#fff; border:1px solid #86efac; font-size:0.82rem; padding:4px 10px; cursor:pointer;" data-word="${w.text}">${w.label}</button>`).join('')}
        </div>
      `;
      chipContainer.querySelectorAll('button').forEach(btn => {
        btn.onclick = () => {
          const w = btn.getAttribute('data-word');
          if (input.value.trim()) {
            input.value = input.value.trim() + ' ' + w;
          } else {
            input.value = w;
          }
          btn.style.background = '#dcfce7';
          btn.style.borderColor = '#16a34a';
          setTimeout(() => {
            btn.style.background = '#fff';
            btn.style.borderColor = '#86efac';
          }, 300);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.focus();
        };
      });
    } else {
      chipContainer.style.display = 'none';
    }
  },

  initTransliteration() {
    const translitDict = {
      'taap': 'ताप', 'tap': 'ताप', 'khokla': 'खोकला', 'khansi': 'खांसी',
      'doke': 'डोके', 'dokedukhi': 'डोकेदुखी', 'sardard': 'सिरदर्द',
      'pot': 'पोट', 'potat': 'पोटात', 'potdukhi': 'पोटदुखी',
      'chhati': 'छाती', 'chhatit': 'छातीत', 'sine': 'सीने',
      'chakkar': 'चक्कर', 'ulti': 'उलटी', 'malmal': 'मळमळ',
      'gham': 'घाम', 'pasina': 'पसीना', 'shwas': 'श्वास', 'dhap': 'धाप', 'dam': 'दम',
      'angdukhi': 'अंगदुखी', 'sandhedukhi': 'सांधेदुखी', 'gudgha': 'गुडघा',
      'gudghe': 'गुडघे', 'sooj': 'सूज', 'sujan': 'सूजन', 'kambar': 'कंबर',
      'paay': 'पाय', 'haat': 'हात', 'dole': 'डोळे', 'kaan': 'कान', 'naak': 'नाक',
      'rakta': 'रक्त', 'khoon': 'खून', 'jakham': 'जखम', 'ghav': 'घाव', 'thandi': 'थंडी',
      'dengue': 'डेंग्यू', 'malaria': 'मलेरिया', 'sugar': 'शुगर', 'bp': 'बीपी'
    };

    const attachTranslit = (el) => {
      if (!el || el._translitSetup) return;
      el._translitSetup = true;

      el.addEventListener('keyup', (e) => {
        if (this.language !== 'mr' && this.language !== 'hi') return;
        if (e.key === ' ' || e.code === 'Space') {
          const val = el.value;
          const cursorPos = el.selectionStart;
          const leftText = val.slice(0, cursorPos);
          const rightText = val.slice(cursorPos);
          const tokens = leftText.split(/\s+/);
          if (tokens.length >= 2) {
            const rawWord = tokens[tokens.length - 2].toLowerCase().trim();
            const converted = translitDict[rawWord];
            if (converted) {
              const lastPos = leftText.lastIndexOf(tokens[tokens.length - 2]);
              if (lastPos !== -1) {
                const newLeft = leftText.slice(0, lastPos) + converted + leftText.slice(lastPos + tokens[tokens.length - 2].length);
                el.value = newLeft + rightText;
                el.setSelectionRange(newLeft.length, newLeft.length);
                el.dispatchEvent(new Event('input', { bubbles: true }));
              }
            }
          }
        }
      });
    };

    ['reg-name', 'chief-complaint-input', 'chat-patient-input'].forEach(id => {
      attachTranslit(document.getElementById(id));
    });
  },

  toggleVoiceRecording(targetInputId) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      App.toast('Voice recording is supported in Google Chrome & Edge. Please type or tap symptoms.', 'info');
      return;
    }

    if (this.isRecording && this.speechRecognition) {
      try {
        this.speechRecognition.stop();
      } catch (e) { }
      this.stopVoiceRecording();
      return;
    }

    try {
      this.speechRecognition = new SpeechRecognition();
      this.speechRecognition.continuous = false;
      this.speechRecognition.interimResults = false;

      if (this.language === 'mr') this.speechRecognition.lang = 'mr-IN';
      else if (this.language === 'hi') this.speechRecognition.lang = 'hi-IN';
      else this.speechRecognition.lang = 'en-IN';

      this.speechRecognition.onresult = (event) => {
        if (event.results && event.results[0] && event.results[0][0]) {
          const transcript = event.results[0][0].transcript;
          const targetInput = document.getElementById(targetInputId) || document.getElementById('chief-complaint-input') || document.getElementById('chat-patient-input');
          if (targetInput) {
            targetInput.value = (targetInput.value ? targetInput.value + ' ' : '') + transcript;
            targetInput.dispatchEvent(new Event('input', { bubbles: true }));
            targetInput.focus();
          }
        }
        this.stopVoiceRecording();
      };

      this.speechRecognition.onerror = (e) => {
        console.warn('Voice recognition note:', e.error);
        this.stopVoiceRecording();
      };

      this.speechRecognition.onend = () => {
        this.stopVoiceRecording();
      };

      this.speechRecognition.start();
      this.isRecording = true;
      const btns = document.querySelectorAll('.btn-voice');
      btns.forEach(b => b.classList.add('recording'));

      const langNames = { en: 'English', hi: 'हिन्दी', mr: 'मराठी' };
      App.toast(`🎙️ Listening in ${langNames[this.language]}... Speak clearly into microphone.`, 'success');
    } catch (err) {
      console.warn('Voice start exception:', err);
      this.stopVoiceRecording();
    }
  },

  stopVoiceRecording() {
    this.isRecording = false;
    const btns = document.querySelectorAll('.btn-voice');
    btns.forEach(b => b.classList.remove('recording'));
  },

  showStep(stepNum) {
    this.currentStep = stepNum;
    document.querySelectorAll('.kiosk-step').forEach(el => el.style.display = 'none');
    const target = document.getElementById(`kiosk-step-${stepNum}`);
    if (target) target.style.display = 'block';

    // Update Stepper UI
    document.querySelectorAll('.step-indicator').forEach(el => {
      const s = parseInt(el.getAttribute('data-step'));
      el.classList.remove('active', 'completed');
      if (s === stepNum) el.classList.add('active');
      else if (s < stepNum) el.classList.add('completed');
    });

    if (stepNum === 3) {
      this.renderSymptomPills();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  setupEventListeners() {
    // Language pill buttons on Kiosk home
    document.querySelectorAll('.kiosk-lang-pill').forEach(btn => {
      btn.onclick = () => {
        const lang = btn.getAttribute('data-lang');
        this.setLanguage(lang);
      };
    });

    // Step 1: Mode buttons
    const btnNew = document.getElementById('btn-mode-new');
    if (btnNew) {
      btnNew.onclick = () => {
        this.patientData = null;
        this.encounterData = null;
        this.conversationHistory = [];
        this.resetIntakeUI();
        this.showStep(2);
      };
    }

    const btnLookup = document.getElementById('btn-mode-lookup');
    if (btnLookup) {
      btnLookup.onclick = () => {
        document.getElementById('lookup-modal').classList.add('active');
      };
    }

    // Lookup Modal submit
    const btnDoLookup = document.getElementById('btn-do-lookup');
    if (btnDoLookup) {
      btnDoLookup.onclick = async () => {
        const query = document.getElementById('lookup-query-input').value.trim();
        if (!query) return;
        try {
          const res = await API.lookupPatient(query);
          if (res.found && res.patient) {
            this.handlePatientFound(res.patient);
            document.getElementById('lookup-modal').classList.remove('active');
          } else {
            App.toast('No record found with that MediID or phone number.', 'error');
          }
        } catch (e) {
          App.toast(e.message, 'error');
        }
      };
    }

    // Department tile selector cards
    document.querySelectorAll('.dept-card-select').forEach(card => {
      card.onclick = () => {
        const dept = card.getAttribute('data-dept');
        this.preferredDept = dept;
        const select = document.getElementById('reg-dept');
        if (select) select.value = dept;

        document.querySelectorAll('.dept-card-select').forEach(c => c.classList.remove('active'));
        card.classList.add('active');
      };
    });

    // Step 2: Demographics Form Submit & Live Input Constraints
    const regAgeInput = document.getElementById('reg-age');
    if (regAgeInput) {
      regAgeInput.oninput = () => {
        const digits = regAgeInput.value.replace(/\D/g, '').slice(0, 2);
        regAgeInput.value = digits;
      };
    }

    const regPhoneInput = document.getElementById('reg-phone');
    if (regPhoneInput) {
      regPhoneInput.oninput = () => {
        regPhoneInput.value = regPhoneInput.value.replace(/\D/g, '').slice(0, 10);
      };
    }

    const formReg = document.getElementById('patient-reg-form');
    if (formReg) {
      formReg.onsubmit = async (e) => {
        e.preventDefault();
        const fullName = document.getElementById('reg-name').value.trim();
        const ageRaw = document.getElementById('reg-age').value.trim();
        const age = parseInt(ageRaw, 10);
        const gender = document.getElementById('reg-gender').value;
        const phone = document.getElementById('reg-phone').value.trim();
        const dept = document.getElementById('reg-dept').value;

        if (!/^\d{1,2}$/.test(ageRaw) || isNaN(age) || age < 0 || age > 99) {
          App.toast('Please enter a valid age between 0 and 99.', 'error');
          return;
        }
        if (!/^\d{10}$/.test(phone)) {
          App.toast('Please enter a valid 10-digit phone number (numbers only).', 'error');
          return;
        }

        const langName = this.language === 'mr' ? 'Marathi' : (this.language === 'hi' ? 'Hindi' : 'English');

        try {
          if (!this.patientData) {
            // New Registration
            const res = await API.registerPatient({
              full_name: fullName,
              age: age,
              gender: gender,
              phone_number: phone,
              primary_language: langName
            });
            this.patientData = res.patient;
          }
          this.preferredDept = dept;
          this.showStep(3); // Go to chief complaint
        } catch (err) {
          App.toast(err.message, 'error');
        }
      };
    }

    // Step 3: Chief Complaint Submit
    const btnSubmitComplaint = document.getElementById('btn-submit-complaint');
    if (btnSubmitComplaint) {
      btnSubmitComplaint.onclick = async () => {
        const complaint = document.getElementById('chief-complaint-input').value.trim();
        if (!complaint) {
          App.toast(
            this.language === 'mr' ? 'कृपया आपला त्रास सांगा किंवा माईक दाबून बोला.' :
              (this.language === 'hi' ? 'कृपया अपनी बीमारी बताएं या माइक से बोलें।' : 'Please enter or speak your symptoms.'),
            'error'
          );
          return;
        }

        try {
          const encRes = await API.startEncounter({
            patient_id: this.patientData.patient_id,
            chief_complaint: complaint,
            intake_mode: 'SELF_KIOSK',
            department: this.preferredDept || 'General Medicine'
          });
          this.encounterData = encRes.encounter;
          this.encounterData.chief_complaint = complaint;
          this.resetDocumentUploads();

          this.startAIConsultation(complaint);
          this.showStep(4);
        } catch (err) {
          App.toast(err.message, 'error');
        }
      };
    }

    // Step 4: Chat input submit
    const btnChatSend = document.getElementById('btn-chat-send');
    if (btnChatSend) {
      btnChatSend.onclick = () => this.sendChatMessage();
    }
    const inputChat = document.getElementById('chat-patient-input');
    if (inputChat) {
      inputChat.onkeydown = (e) => {
        if (e.key === 'Enter') this.sendChatMessage();
      };
    }

    // Step 5: Document Upload
    const inputDocFile = document.getElementById('doc-file-input');
    if (inputDocFile) {
      inputDocFile.onchange = () => this.handleDocUpload();
    }
  },

  handlePatientFound(patient) {
    this.encounterData = null;
    this.conversationHistory = [];
    this.resetIntakeUI();
    this.patientData = patient;
    document.getElementById('reg-name').value = patient.full_name;
    document.getElementById('reg-age').value = patient.age;
    document.getElementById('reg-gender').value = patient.gender;
    document.getElementById('reg-phone').value = patient.phone_number;

    const pastVisits = patient.encounters ? patient.encounters.length : 0;
    App.toast(`Identified Patient: ${patient.full_name} (${patient.medi_id}) - ${pastVisits} past visit(s)`, 'success');
    this.showStep(2);
  },

  async startAIConsultation(chiefComplaint) {
    this.conversationHistory = [];
    const chatContainer = document.getElementById('chat-messages');
    chatContainer.innerHTML = '';

    // Initial greeting in chosen language
    let greeting = '';
    if (this.language === 'mr') {
      greeting = `नमस्कार ${this.patientData.full_name}. मी मेडीकियोस्क एआय सहाय्यक आहे. मी आपली तक्रार नोंदवली आहे: "${chiefComplaint}". डॉक्टरांसाठी संपूर्ण केस नोट तयार करण्यासाठी मी काही सोपे प्रश्न विचारत आहे.`;
    } else if (this.language === 'hi') {
      greeting = `नमस्ते ${this.patientData.full_name}. मैं मेडीकियोस्क एआई हूं। मैंने आपकी मुख्य शिकायत नोट कर ली है: "${chiefComplaint}"। डॉक्टर साहब के लिए केस नोट तैयार करने हेतु मैं कुछ संक्षिप्त प्रश्न पूछूंगा।`;
    } else {
      greeting = `Namaste ${this.patientData.full_name}. I am MediKiosk AI. I have noted your complaint: "${chiefComplaint}". I will ask a few quick follow-up questions to prepare a structured report for the doctor.`;
    }

    this.appendChatBubble('ai', greeting);
    await this.fetchNextAIQuestion();
  },

  async fetchNextAIQuestion() {
    try {
      const res = await API.chatAI(this.encounterData.chief_complaint, this.conversationHistory);

      if (res.is_complete) {
        await this.handleAIComplete(res);
      } else {
        const questionText = res.next_question;
        this.appendChatBubble('ai', questionText);
        this.renderQuickPills(this.encounterData.chief_complaint, res.turn_number || 1);
      }
    } catch (e) {
      console.error(e);
      const fallback = this.language === 'mr' ? 'हा त्रास किती दिवसांपासून आहे आणि किती तीव्र वाटतोय?' :
        (this.language === 'hi' ? 'यह तकलीफ कितने दिनों से है और कितनी तेज है?' :
          'Could you describe how many days you have had this problem and how severe it feels?');
      this.appendChatBubble('ai', fallback);
    }
  },

  appendChatBubble(sender, text) {
    const chatContainer = document.getElementById('chat-messages');
    const bubble = document.createElement('div');
    bubble.className = `chat-bubble ${sender}`;
    bubble.textContent = text;
    chatContainer.appendChild(bubble);
    chatContainer.scrollTop = chatContainer.scrollHeight;

    this.conversationHistory.push({ sender, text });
  },

  renderQuickPills(complaint, turn) {
    const container = document.getElementById('quick-response-pills');
    container.innerHTML = '';

    let pills = [];
    if (this.language === 'mr') {
      if (turn === 1) pills = ["आज अचानक सुरू झाले", "२-३ दिवसांपासून", "१ आठवड्यापेक्षा जास्त", "हलका त्रास आहे", "फार जास्त दुखते"];
      else if (turn === 2) pills = ["हो, डाव्या हाताकडे कळ जाते", "कुठेही पसरत नाही", "चालताना जास्त दुखते", "सतत दुखत राहते", "थांबून थांबून दुखते"];
      else if (turn === 3) pills = ["भरपूर घाम येतो", "धाप लागते / श्वास घेण्यास त्रास", "थंडी वाजून ताप येतो", "मळमळ व उलट्या होतात", "दुसरा काही त्रास नाही"];
      else pills = ["त्रास ५/१० प्रमाणात आहे", "तीव्र त्रास ८/१० आहे", "याआधी असा त्रास नव्हता", "गोळ्या घेतल्या पण आराम नाही", "कोणतीही गोळी घेतली नाही"];
    } else if (this.language === 'hi') {
      if (turn === 1) pills = ["आज अचानक शुरू हुआ", "2-3 दिनों से है", "1 हफ्ते से ज्यादा हो गया", "हल्का दर्द है", "बहुत तेज दर्द है"];
      else if (turn === 2) pills = ["हां, बाएं हाथ में दर्द खिंचता है", "दर्द फैलता नहीं है", "चलने पर दर्द बढ़ता है", "लगातार दर्द रहता है", "रुक-रुक कर दर्द उठता है"];
      else if (turn === 3) pills = ["पसीना बहुत आ रहा है", "सांस फूल रही है", "कंपकंपी के साथ बुखार है", "उल्टी और जी मिचलाना है", "कोई अन्य लक्षण नहीं"];
      else pills = ["दर्द 5/10 के करीब है", "बहुत तेज दर्द 8/10 है", "पहले कभी ऐसा नहीं हुआ", "पैरासिटामोल ली पर आराम नहीं", "कोई दवाई नहीं ली"];
    } else {
      if (turn === 1) pills = ["Started suddenly today", "Since 2-3 days", "Over 1 week ago", "Mild discomfort", "Severe sharp pain"];
      else if (turn === 2) pills = ["Yes, radiates to arm/jaw", "No radiation", "Worse when walking", "Constant pain", "Comes and goes"];
      else if (turn === 3) pills = ["Accompanied by sweating", "Breathlessness present", "High fever with chills", "Nausea & vomiting", "No other symptom"];
      else pills = ["Pain intensity 5/10", "Severe 8/10", "No previous history", "Taking paracetamol", "First time experiencing this"];
    }

    pills.forEach(pillText => {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'quick-pill';
      pill.textContent = pillText;
      pill.onclick = () => {
        const input = document.getElementById('chat-patient-input');
        if (input) {
          input.value = pillText;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.focus();
        }
        container.querySelectorAll('.quick-pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        setTimeout(() => {
          this.sendChatMessage();
        }, 280);
      };
      container.appendChild(pill);
    });
  },

  async sendChatMessage() {
    const input = document.getElementById('chat-patient-input');
    const text = input.value.trim();
    if (!text) return;

    input.value = '';
    this.appendChatBubble('patient', text);

    const waitText = this.language === 'mr' ? 'मेडीकियोस्क एआय विचार करत आहे...' :
      (this.language === 'hi' ? 'मेडीकियोस्क एआई विश्लेषण कर रहा है...' : 'MediKiosk AI is analyzing...');
    document.getElementById('quick-response-pills').innerHTML = `<span style="color:var(--text-muted);font-size:0.85rem;">${waitText}</span>`;

    await this.fetchNextAIQuestion();
  },

  async handleAIComplete(summaryResult) {
    this.aiSummary = summaryResult;
    await API.finalizeAI(this.encounterData.encounter_id, summaryResult);

    const chatContainer = document.getElementById('chat-messages');
    const summaryCard = document.createElement('div');
    summaryCard.className = 'glass-card';
    summaryCard.style.marginTop = '15px';
    summaryCard.style.border = summaryResult.red_flags_present ? '2px solid #ef4444' : '1px solid #10b981';

    const cardTitle = this.language === 'mr' ? 'क्लिनिकल विचारपूस पूर्ण झाली' :
      (this.language === 'hi' ? 'क्लिनिकल पूछताछ पूर्ण हुई' : 'Clinical Case Intake Complete');
    const priorityLabel = summaryResult.red_flags_present ?
      (this.language === 'mr' ? 'तातडीचे / RED FLAG' : (this.language === 'hi' ? 'उच्च प्राथमिकता / RED FLAG' : 'HIGH PRIORITY / RED FLAG')) :
      (this.language === 'mr' ? 'नियमित ट्रायज' : (this.language === 'hi' ? 'सामान्य ट्रायज' : 'ROUTINE TRIAGE'));

    const btnNext = this.language === 'mr' ? 'कागदपत्रे / अहवाल अपलोड करा &rarr;' :
      (this.language === 'hi' ? 'दस्तावेज / जांच रिपोर्ट अपलोड करें &rarr;' : 'Proceed to Document / Photo Upload &rarr;');

    summaryCard.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
        <h4 style="color:#0f172a; font-weight:800;">${cardTitle}</h4>
        <span class="badge ${summaryResult.red_flags_present ? 'badge-emergency' : 'badge-routine'}">
          ${priorityLabel}
        </span>
      </div>
      <p style="font-size:0.92rem; color:#334155; margin-bottom:6px; line-height:1.5;"><b>HPI Summary:</b> ${summaryResult.hpi}</p>
      <p style="font-size:0.85rem; color:#64748b;"><b>Duration:</b> ${summaryResult.duration} | <b>Associated:</b> ${summaryResult.associated_symptoms.join(', ')}</p>
      <button class="btn-primary" style="margin-top:14px; width:100%;" onclick="KioskController.showStep(5)">
        ${btnNext}
      </button>
    `;
    chatContainer.appendChild(summaryCard);
    chatContainer.scrollTop = chatContainer.scrollHeight;
    document.getElementById('quick-response-pills').innerHTML = '';
  },

  async handleDocUpload() {
    const fileInput = document.getElementById('doc-file-input');
    const fileType = document.getElementById('doc-type-select').value;
    const file = fileInput.files[0];
    if (!file) return;
    if (!this.encounterData || !this.encounterData.encounter_id) {
      fileInput.value = '';
      App.toast('Please complete Your Details and Health Issue first before uploading reports.', 'error');
      return;
    }

    const previewList = document.getElementById('uploaded-docs-list');
    const loadingBadge = document.createElement('div');
    loadingBadge.className = 'badge badge-priority';
    loadingBadge.textContent = `Processing OCR & Verification for ${file.name}...`;
    previewList.appendChild(loadingBadge);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('encounter_id', this.encounterData.encounter_id);
    formData.append('file_type', fileType);

    try {
      const res = await API.uploadDocument(formData);
      loadingBadge.remove();
      App.toast(`Document processed successfully: ${file.name}`, 'success');

      const att = res.attachment;
      const item = document.createElement('div');
      item.className = 'glass-card';
      item.style.padding = '12px';
      item.style.marginTop = '10px';

      let extraHtml = '';
      if (att.parsed_lab_values && att.parsed_lab_values.panels && Object.keys(att.parsed_lab_values.panels).length > 0) {
        extraHtml = `<div style="margin-top:8px; font-size:0.82rem; color:#0284c7;">
          <b>OCR Extracted Lab Values:</b> ${Object.entries(att.parsed_lab_values.panels).map(([k, v]) => `${k}: ${v.value} ${v.unit} (${v.status})`).join(' | ')}
        </div>`;
      }
      if (att.watermarked_path) {
        extraHtml += `<div style="margin-top:6px; font-size:0.8rem; color:#10b981;">Watermark stamped: Patient MediID & Time</div>`;
      }

      item.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span style="font-weight:600; color:#0f172a;">📄 ${att.file_name}</span>
          <span class="badge badge-neutral">${att.file_type}</span>
        </div>
        ${extraHtml}
      `;
      previewList.appendChild(item);
      fileInput.value = '';
    } catch (err) {
      loadingBadge.remove();
      fileInput.value = '';
      App.toast(`Upload error: ${err.message}`, 'error');
    }
  },

  finishIntake() {
    document.getElementById('token-medi-id').textContent = this.patientData.medi_id;
    document.getElementById('token-patient-name').textContent = this.patientData.full_name;
    document.getElementById('token-dept').textContent = this.encounterData.department;

    const tokenSeqEl = document.getElementById('token-seq');
    if (tokenSeqEl) {
      const tokNum = this.encounterData.token_number || 1;
      tokenSeqEl.textContent = `#${tokNum.toString().padStart(3, '0')}`;
    }

    this.showStep(6);
  },

  printSlip() {
    if (!this.encounterData) return;
    window.open(`/api/queue/${this.encounterData.encounter_id}/thermal-slip`, '_blank');
  },

  downloadBriefingPdf() {
    if (!this.encounterData) return;
    window.open(`/api/doctor/encounter/${this.encounterData.encounter_id}/briefing-pdf`, '_blank');
  }
};

window.KioskController = KioskController;
