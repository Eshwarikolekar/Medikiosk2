import json
import re
from typing import List, Dict, Any, Optional
from backend.config import GEMINI_API_KEY

SYSTEM_PROMPT = """You are MediKiosk AI, an automated medical history taker in an Indian government hospital OPD.
Your goal is to ask follow-up questions based on the patient's complaints to build a structured clinical summary for the doctor.

RULES:
1. Ask exactly ONE clear, concise question at a time.
2. Adapt each question based on previous answers (onset, severity, location, progression, triggers).
3. Do NOT provide diagnoses, treatments, or medical advice.
4. Keep questions brief and easy to understand for individuals with basic education.
5. Limit the consultation to a maximum of 4 to 6 essential questions.
6. When complete (after 4-6 questions or when sufficient detail is collected), output the final summary strictly in JSON format matching the schema:
   {
     "is_complete": true,
     "hpi": "<History of Present Illness summary>",
     "duration": "<Duration of symptoms>",
     "associated_symptoms": ["<Symptom 1>", "<Symptom 2>"],
     "red_flags_present": false
   }
If NOT complete yet, output strictly JSON:
   {
     "is_complete": false,
     "next_question": "<Your single concise question>"
   }
"""

RED_FLAG_KEYWORDS = [
    "chest pain", "left arm", "jaw pain", "sweating profusely", "breathlessness", 
    "shortness of breath", "unconscious", "fainted", "blood in cough", "hemoptysis", 
    "slurred speech", "paralysis", "convulsions", "severe head injury", "high fever with stiff neck",
    "sudden loss of vision",
    # Hindi Red Flags
    "सीने में दर्द", "छाती में दर्द", "सांस फूलना", "बेहोश", "खांसी में खून", "चक्कर", "दौरा",
    # Marathi Red Flags
    "छातीत दुखणे", "धाप लागणे", "श्वास घेण्यास त्रास", "बेहोश", "खोकल्यातून रक्त", "अत्यंत तीव्र वेदना", "पक्षाघात"
]

class ClinicalRuleEngine:
    """Deterministic, high-reliability clinical case-taking rule engine when Gemini is offline."""
    
    QUESTION_FLOWS_EN = {
        "chest": [
            "Does the pain spread or radiate anywhere, such as to your left arm, neck, or jaw?",
            "How many hours or days have you had this chest discomfort, and did it start suddenly?",
            "Are you experiencing any sweating, breathlessness, or nausea along with the pain?",
            "On a scale of 1 to 10, how severe is the pain right now?",
            "Does the pain get worse with walking, exertion, or deep breathing?"
        ],
        "cough": [
            "How long have you had this cough, and is it dry or producing phlegm (sputum)?",
            "Are you running a fever or feeling chills, especially in the evenings?",
            "Have you noticed any blood in your cough or difficulty breathing while lying down?",
            "Have you experienced any unintentional weight loss or loss of appetite?",
            "Does anyone in your household or workplace have similar prolonged cough symptoms?"
        ],
        "fever": [
            "How many days has the fever been present, and is it continuous or does it come and go?",
            "Do you have chills, body aches, shivering, or a severe headache?",
            "Have you noticed any skin rash, burning sensation while urinating, or stomach upset?",
            "Have you taken any fever medicines like Paracetamol, and did the fever come down?",
            "Are you able to drink water and eat normally, or do you feel extreme dizziness?"
        ],
        "abdominal": [
            "Where exactly is the pain located (upper abdomen, lower side, near navel)?",
            "How long has the pain lasted, and is it constant or coming in waves (cramps)?",
            "Have you had any vomiting, loose stools, or difficulty passing gas?",
            "Does the pain worsen after eating meals or when you press the area?",
            "Have you noticed any yellowing of your eyes or dark-colored urine?"
        ],
        "headache": [
            "Did this headache start suddenly like a thunderclap or build up gradually?",
            "How many days or hours have you had this headache, and which part of the head hurts?",
            "Do you have any vomiting, visual blurring, or sensitivity to bright lights?",
            "Do you feel any neck stiffness or fever accompanying the headache?",
            "On a scale of 1 to 10, how would you rate the intensity of the pain?"
        ],
        "joint": [
            "Which joints are affected (knees, ankles, shoulders, fingers), and is there swelling?",
            "How long has this pain been present, and was there any recent fall, injury, or twist?",
            "Is the pain worse in the morning when you wake up, and does it ease with movement?",
            "Are you able to bear weight and walk without support?",
            "Have you noticed any redness, heat over the joint, or fever?"
        ],
        "default": [
            "When did this problem first start, and did it begin suddenly or gradually?",
            "On a scale from 1 to 10 (1 being mild, 10 being unbearable), how severe does it feel?",
            "Are there any other symptoms you are noticing along with this problem?",
            "Does anything make the symptom better or worse (resting, eating, moving)?",
            "Have you taken any medication for this or visited another clinic before coming today?"
        ]
    }

    QUESTION_FLOWS_MR = {
        "chest": [
            "हा त्रास डाव्या हाताकडे, मानेकडे किंवा जबड्याकडे पसरतो का?",
            "छातीत दुखणे किती तासांपासून किंवा दिवसांपासून आहे आणि अचानक सुरू झाले का?",
            "दुखण्यासोबत घाम येणे, धाप लागणे किंवा मळमळ जाणवते का?",
            "१ ते १० च्या प्रमाणात हा त्रास सध्या किती तीव्र वाटतोय?",
            "चालताना किंवा पायऱ्या चढताना छातीत दुखणे वाढते का?"
        ],
        "cough": [
            "खोकला किती दिवसांपासून आहे आणि कोरडा आहे की कफ पडतो?",
            "संध्याकाळी किंवा रात्री अंग गरम होऊन ताप भरतो का?",
            "खोकल्यातून रक्त पडणे किंवा झोपताना श्वास घेण्यास त्रास होतो का?",
            "भूक मंदावणे किंवा वजन कमी होणे असे काही जाणवले आहे का?",
            "घरातील इतर कोणाला असाच सततचा खोकला आहे का?"
        ],
        "fever": [
            "ताप किती दिवसांपासून येत आहे, आणि तो सतत राहतो की थंडी वाजून येतो?",
            "अंगदुखी, डोकेदुखी, हुडहुडी किंवा थरथरणे जाणवते का?",
            "अंगावर बारीक पुरळ, लघवी करताना जळजळ किंवा पोटात मळमळ होते का?",
            "पॅरासिटामॉल किंवा इतर औषध घेतल्यावर ताप उतरतो का?",
            "पाणी आणि अन्न नीट जात आहे का, की खूप जास्त चक्कर किंवा अशक्तपणा येतो?"
        ],
        "abdominal": [
            "पोटात नेमके कुठे दुखत आहे (वरच्या भागात, बेंबीजवळ की खालच्या बाजूला)?",
            "दुखणे सतत आहे की थांबून थांबून मुरडा येऊन दुखते?",
            "उलट्या, जुलाब किंवा शौचास साफ न होण्याचा त्रास होतोय का?",
            "जेवणानंतर किंवा पोटाला हात लावल्यास दुखणे जास्त वाढते का?",
            "लघवी पिवळी होणे किंवा डोळे पिवळसर दिसणे असे काही जाणवले का?"
        ],
        "headache": [
            "डोकेदुखी अचानक तीव्र सुरू झाली की हळूहळू वाढत गेली?",
            "डोक्याचा कोणता भाग जास्त दुखतो (कपाळ, मागचा भाग की अर्धे डोके)?",
            "डोकेदुखीसोबत उलट्या, डोळ्यांसमोर अंधारी किंवा तीव्र प्रकाशाचा त्रास होतो का?",
            "मान ताठ होणे किंवा डोकेदुखीसोबत ताप भरतो का?",
            "१ ते १० च्या प्रमाणात दुखण्याची तीव्रता किती वाटते?"
        ],
        "joint": [
            "कोणत्या सांध्यांमध्ये त्रास आहे (गुडघे, कंबर, खांदे, घोटे) आणि सूज आली आहे का?",
            "हा त्रास किती दिवसांपासून आहे, आणि पडल्यामुळे किंवा मुरगळल्यामुळे झाला का?",
            "सकाळी झोपेतून उठल्यावर सांधे जास्त आखडतात का?",
            "आधाराशिवाय व्यवस्थित चालता येते का?",
            "सांध्यांवर लाली किंवा गरमपणा जाणवतो का?"
        ],
        "default": [
            "हा त्रास नेमका कधी आणि कसा सुरू झाला?",
            "१ ते १० च्या प्रमाणात हा त्रास किती तीव्र वाटतोय?",
            "या त्रासासोबत इतर कोणती लक्षणे जाणवत आहेत?",
            "विश्रांती घेतल्याने किंवा औषध घेतल्याने थोडा आराम मिळतो का?",
            "यापूर्वी यासाठी कोणते डॉक्टर किंवा गोळ्या घेतल्या आहेत का?"
        ]
    }

    QUESTION_FLOWS_HI = {
        "chest": [
            "क्या दर्द बाएं हाथ, गर्दन या जबड़े की तरफ फैलता है?",
            "छाती में यह दर्द कितने समय से है और क्या यह अचानक शुरू हुआ?",
            "दर्द के साथ पसीना आना, सांस फूलना या घबराहट महसूस हो रही है?",
            "1 से 10 के पैमाने पर दर्द की तीव्रता अभी कितनी है?",
            "चलने या गहरी सांस लेने पर क्या दर्द और बढ़ जाता है?"
        ],
        "cough": [
            "खांसी कितने दिनों से है, और सूखी है या बलगम आ रहा है?",
            "क्या शाम के समय बुखार या कंपकंपी महसूस होती है?",
            "क्या खांसी में खून आया है या लेटने पर सांस लेने में दिक्कत होती है?",
            "क्या पिछले कुछ दिनों में भूख कम लगना या वजन घटना महसूस हुआ?",
            "घर में किसी अन्य सदस्य को भी ऐसी खांसी की समस्या है?"
        ],
        "fever": [
            "बुखार कितने दिनों से है, और क्या यह लगातार रहता है या उतर-चढ़कर आता है?",
            "क्या कंपकंपी, तेज सिरदर्द या पूरे बदन में दर्द रहता है?",
            "क्या शरीर पर दाने, पेशाब में जलन या उल्टी की शिकायत है?",
            "क्या पैरासिटामोल लेने पर बुखार उतरता है?",
            "क्या पानी और खाना सामान्य रूप से ले पा रहे हैं?"
        ],
        "abdominal": [
            "पेट में दर्द मुख्य रूप से कहां पर है (ऊपर, नाभि के पास या निचले हिस्से में)?",
            "दर्द लगातार बना हुआ है या रुक-रुक कर मरोड़ जैसा उठता है?",
            "क्या उल्टी, दस्त या पेट फूलने की समस्या हो रही है?",
            "क्या खाना खाने के बाद या दबाने पर दर्द बढ़ता है?",
            "क्या पेशाब का रंग ज्यादा पीला या आंखों में पीलापन है?"
        ],
        "headache": [
            "क्या सिरदर्द अचानक बहुत तेज हुआ या धीरे-धीरे बढ़ा?",
            "सिर का कौन सा हिस्सा ज्यादा दर्द कर रहा है?",
            "क्या उल्टी, चक्कर या तेज रोशनी से परेशानी हो रही है?",
            "क्या गर्दन में अकड़न या बुखार भी है?",
            "1 से 10 के पैमाने पर सिरदर्द कितना तेज है?"
        ],
        "joint": [
            "किस जोड़ में दर्द है (घुटने, कमर, कंधे) और क्या सूजन है?",
            "यह दर्द कब से है और क्या हाल ही में कोई चोट लगी या गिरे थे?",
            "क्या सुबह सोकर उठने पर जोड़ों में ज्यादा अकड़न रहती है?",
            "क्या बिना सहारे के चलने में परेशानी हो रही है?",
            "क्या जोड़ के ऊपर गर्माहट या लालिमा महसूस होती है?"
        ],
        "default": [
            "यह समस्या सबसे पहले कब और कैसे शुरू हुई?",
            "1 से 10 के पैमाने पर आपको यह तकलीफ कितनी ज्यादा लग रही है?",
            "इस समस्या के साथ कोई अन्य लक्षण भी महसूस हो रहे हैं?",
            "क्या आराम करने या किसी दवा से थोड़ा आराम मिलता है?",
            "क्या इसके लिए पहले कोई दवाई ली है?"
        ]
    }
    
    QUESTION_FLOWS = QUESTION_FLOWS_EN
    
    @classmethod
    def detect_language(cls, text: str) -> str:
        # Check Marathi distinct words
        marathi_markers = ["आहे", "होतोय", "होते", "नाही", "दुखत", "त्रास", "दिवस", "ताप", "खोकला", "पोटात", "छातीत", "कंबर", "डोके", "गुडघा", "उलट्या", "सांधे"]
        if any(w in text for w in marathi_markers):
            return "mr"
        # Check Hindi distinct words
        hindi_markers = ["है", "दर्द", "बुखार", "खांसी", "पेट", "छाती", "सिर", "उल्टी", "दस्त", "घुटने", "कमर", "दिन"]
        if any(w in text for w in hindi_markers):
            return "hi"
        return "en"

    @classmethod
    def match_flow(cls, chief_complaint: str) -> str:
        cc = chief_complaint.lower()
        if any(w in cc for w in ["chest", "heart", "angina", "palpitation", "छाती", "छातीत", "सीने", "हृदय"]):
            return "chest"
        if any(w in cc for w in ["cough", "cold", "throat", "sputum", "phlegm", "breath", "खोकला", "सर्दी", "कफ", "खांसी", "सांस", "धाप"]):
            return "cough"
        if any(w in cc for w in ["fever", "temperature", "chills", "dengue", "malaria", "typhoid", "ताप", "बुखार", "थंडी"]):
            return "fever"
        if any(w in cc for w in ["stomach", "abdom", "belly", "vomit", "diarrhea", "loose motion", "gastric", "पोट", "पोटात", "पेट", "उलट्या", "उल्टी", "जुलाब", "दस्त"]):
            return "abdominal"
        if any(w in cc for w in ["headache", "head pain", "migraine", "dizzy", "giddiness", "डोके", "डोकं", "सिर", "सिरदर्द", "चक्कर"]):
            return "headache"
        if any(w in cc for w in ["knee", "leg", "bone", "joint", "back", "neck pain", "fracture", "fall", "sprain", "गुडघा", "सांधे", "कंबर", "हाड", "घुटने", "कमर", "जोड़ों"]):
            return "joint"
        return "default"

    @classmethod
    def get_next_question(cls, chief_complaint: str, conversation_history: List[Dict[str, str]]) -> Dict[str, Any]:
        # Count patient answers so far
        patient_turns = [m for m in conversation_history if m.get("sender") == "patient"]
        turn_count = len(patient_turns)
        
        flow_key = cls.match_flow(chief_complaint)
        lang = cls.detect_language(chief_complaint + " " + " ".join([m.get("text", "") for m in conversation_history]))
        if lang == "mr":
            flow_dict = cls.QUESTION_FLOWS_MR
        elif lang == "hi":
            flow_dict = cls.QUESTION_FLOWS_HI
        else:
            flow_dict = cls.QUESTION_FLOWS_EN

        questions = flow_dict.get(flow_key, flow_dict["default"])
        
        # If 4 or 5 questions already answered, complete consultation!
        if turn_count >= len(questions) or turn_count >= 5:
            return cls.generate_summary(chief_complaint, conversation_history)
            
        next_q = questions[turn_count]
        return {
            "is_complete": False,
            "next_question": next_q,
            "turn_number": turn_count + 1,
            "max_turns": min(len(questions), 5)
        }
        
    @classmethod
    def generate_summary(cls, chief_complaint: str, conversation_history: List[Dict[str, str]]) -> Dict[str, Any]:
        combined_text = chief_complaint + " " + " ".join([m.get("text", "") for m in conversation_history])
        combined_lower = combined_text.lower()
        
        # Check red flags
        red_flags_present = any(rf in combined_lower for rf in RED_FLAG_KEYWORDS)
        
        # Extract duration clues
        duration_match = re.search(r"(\d+\s*(?:day|days|hour|hours|week|weeks|month|months|year|years))", combined_lower)
        duration = duration_match.group(1) if duration_match else "3 to 5 days"
        
        # Extract associated symptoms
        potential_symptoms = [
            ("fever", "Fever"),
            ("cough", "Cough"),
            ("shortness of breath", "Dyspnea / Breathlessness"),
            ("breathless", "Breathlessness"),
            ("sweat", "Diaphoresis / Sweating"),
            ("nausea", "Nausea"),
            ("vomit", "Vomiting"),
            ("headache", "Headache"),
            ("dizzy", "Dizziness"),
            ("weak", "Generalized Weakness"),
            ("swell", "Localized Swelling"),
            ("pain", "Localized Pain"),
            ("left arm", "Radiation to Left Arm")
        ]
        
        associated = []
        for term, label in potential_symptoms:
            if term in combined_lower and label not in associated:
                associated.append(label)
        if not associated:
            associated = ["Discomfort as per presenting complaint"]
            
        # Build structured HPI narrative
        patient_answers = [m.get("text", "") for m in conversation_history if m.get("sender") == "patient"]
        answers_summary = "; ".join(patient_answers[:4]) if patient_answers else "Onset reported without significant relieving factors"
        
        hpi = f"Patient presents with {chief_complaint}. Duration noted as {duration}. Clinical follow-up indicates: {answers_summary}."
        if red_flags_present:
            hpi += " CRITICAL: High-risk indicators identified during clinical elicitation."

        return {
            "is_complete": True,
            "hpi": hpi,
            "duration": duration,
            "associated_symptoms": associated,
            "red_flags_present": red_flags_present
        }


class AIEngine:
    def __init__(self, api_key: Optional[str] = None):
        self.api_key = api_key or GEMINI_API_KEY
        self._gemini_client = None
        if self.api_key:
            try:
                from google import genai
                self._gemini_client = genai.Client(api_key=self.api_key)
            except Exception as e:
                print(f"[AIEngine] Gemini Client init failed: {e}. Will fallback to ClinicalRuleEngine.")
                self._gemini_client = None

    def process_turn(self, chief_complaint: str, conversation_history: List[Dict[str, str]]) -> Dict[str, Any]:
        """
        Process a conversational turn. Returns either:
        {"is_complete": False, "next_question": "..."}
        or
        {"is_complete": True, "hpi": "...", "duration": "...", "associated_symptoms": [...], "red_flags_present": bool}
        """
        # If Gemini is configured, attempt LLM call
        if self._gemini_client:
            try:
                return self._call_gemini(chief_complaint, conversation_history)
            except Exception as e:
                print(f"[AIEngine] Gemini API error: {e}. Using ClinicalRuleEngine fallback.")
                
        # High-performance, offline clinical fallback
        return ClinicalRuleEngine.get_next_question(chief_complaint, conversation_history)

    def _call_gemini(self, chief_complaint: str, conversation_history: List[Dict[str, str]]) -> Dict[str, Any]:
        transcript_lines = [f"Chief Complaint: {chief_complaint}"]
        for msg in conversation_history:
            role = "AI" if msg.get("sender") == "ai" else "Patient"
            transcript_lines.append(f"{role}: {msg.get('text', '')}")
            
        full_prompt = SYSTEM_PROMPT + "\n\nCONVERSATION SO FAR:\n" + "\n".join(transcript_lines) + "\n\nProvide the next JSON response:"
        
        response = self._gemini_client.models.generate_content(
            model="gemini-2.5-flash",
            contents=full_prompt,
        )
        
        raw_text = response.text.strip()
        # Clean markdown codeblocks if returned
        if raw_text.startswith("```json"):
            raw_text = raw_text[7:]
        if raw_text.startswith("```"):
            raw_text = raw_text[3:]
        if raw_text.endswith("```"):
            raw_text = raw_text[:-3]
        raw_text = raw_text.strip()
        
        parsed = json.loads(raw_text)
        return parsed
