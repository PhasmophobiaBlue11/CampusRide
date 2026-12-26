import base64
import json
import re
import subprocess
import threading
import time
import urllib.request
import cv2
import numpy as np
from flask import Flask, request, jsonify
from flask_cors import CORS
from open_image_models import LicensePlateDetector
from rapidocr_onnxruntime import RapidOCR

app = Flask(__name__)
CORS(app)

print("[CampusRide Python ALPR] Loading YOLO plate detector + RapidOCR ONNX...")
DETECTOR = LicensePlateDetector(detection_model="yolo-v9-t-384-license-plate-end2end")
OCR = RapidOCR()
print("[CampusRide Python ALPR] Ready on http://127.0.0.1:5055 (0.17s/frame, unlimited)")

VALID_IN_STATES = {
    "AP","AR","AS","BR","CG","CH","DD","DL","DN","GA","GJ","HP","HR","JH","JK",
    "KA","KL","LA","LD","MH","ML","MN","MP","MZ","NL","OD","OR","PB","PY","RJ",
    "SK","TN","TR","TS","UK","UP","WB","AN"
}

TO_LETTER = {"0": "O", "1": "I", "2": "Z", "4": "A", "5": "S", "6": "G", "7": "T", "8": "B"}
TO_DIGIT = {"O": "0", "D": "0", "Q": "0", "I": "1", "L": "1", "Z": "2", "A": "4", "S": "5", "G": "6", "T": "7", "B": "8"}

def map_char(ch, want_digit):
    if want_digit:
        return ch if "0" <= ch <= "9" else TO_DIGIT.get(ch, ch)
    return ch if "A" <= ch <= "Z" else TO_LETTER.get(ch, ch)

def repair_indian_plate(raw):
    s = re.sub(r"[^A-Z0-9]", "", str(raw or "").upper())
    if len(s) < 8 or len(s) > 11:
        return None
    for rto_len in (2, 1):
        series_len = len(s) - 2 - rto_len - 4
        if series_len < 1 or series_len > 3:
            continue
        st = map_char(s[0], False) + map_char(s[1], False)
        if st not in VALID_IN_STATES:
            continue
        rto = "".join(map_char(c, True) for c in s[2:2 + rto_len])
        series = "".join(map_char(c, False) for c in s[2 + rto_len:2 + rto_len + series_len])
        num = "".join(map_char(c, True) for c in s[2 + rto_len + series_len:])
        cand = st + rto + series + num
        if re.match(r"^[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}$", cand):
            return cand
    return None

def extract_plate(raw_text):
    up = re.sub(r"\b(IND|1ND|IHD)\b", " ", str(raw_text or "").upper())
    compact = re.sub(r"[^A-Z0-9]", "", up)
    if len(compact) < 7:
        return None
    direct = re.findall(r"[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}", compact)
    for m in direct:
        if m[:2] in VALID_IN_STATES:
            return m
    bh = re.findall(r"[0-9]{2}BH[0-9]{4}[A-Z]{1,2}", compact)
    if bh:
        return bh[0]
    for ln in (10, 9, 8):
        for i in range(0, max(0, len(compact) - ln + 1)):
            rep = repair_indian_plate(compact[i:i + ln])
            if rep:
                return rep
    return None

def ocr_crop(crop):
    h, w = crop.shape[:2]
    # If 2-line square/tall plate, split top & bottom halves for fast rec-only
    if h > w * 0.42:
        mid = int(h * 0.52)
        r1, _ = OCR(crop[:mid, :], use_det=False, use_cls=False, use_rec=True)
        r2, _ = OCR(crop[int(h * 0.44):, :], use_det=False, use_cls=False, use_rec=True)
        t1 = "".join(x[0] if isinstance(x, (list, tuple)) else str(x) for x in (r1 or []))
        t2 = "".join(x[0] if isinstance(x, (list, tuple)) else str(x) for x in (r2 or []))
        return t1 + t2
    res, _ = OCR(crop, use_det=False, use_cls=False, use_rec=True)
    if not res:
        return ""
    return "".join(x[0] if isinstance(x, (list, tuple)) and len(x) == 2 else str(x) for x in res)

@app.get("/health")
def health():
    return jsonify({"ok": True, "engine": "yolo_rapidocr_onnx", "port": 5055})

@app.post("/scan")
def scan():
    t0 = time.time()
    data = request.get_json(silent=True) or {}
    b64 = str(data.get("imageBase64") or "")
    if "," in b64:
        b64 = b64.split(",", 1)[1]
    if not b64:
        return jsonify({"ok": False, "noPlate": True})

    img_bytes = base64.b64decode(b64)
    arr = np.frombuffer(img_bytes, dtype=np.uint8)
    frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if frame is None:
        return jsonify({"ok": False, "noPlate": True})

    plates = DETECTOR.predict(frame)
    if not plates:
        return jsonify({"ok": False, "noPlate": True, "ms": round((time.time() - t0) * 1000, 1)})

    h_img, w_img = frame.shape[:2]
    best_plate = None
    for p in plates:
        x1, y1, x2, y2 = p.bounding_box
        crop = frame[max(0, y1 - 6):min(h_img, y2 + 6), max(0, x1 - 6):min(w_img, x2 + 6)]
        if crop.size == 0:
            continue
        raw = ocr_crop(crop)
        cand = extract_plate(raw)
        if cand:
            best_plate = cand
            break

    ms = round((time.time() - t0) * 1000, 1)
    if best_plate:
        return jsonify({"ok": True, "plate": best_plate, "ms": ms})
    return jsonify({"ok": False, "blurry": True, "plateDetected": True, "ms": ms})

def start_mobile_bridge_tunnel():
    while True:
        try:
            proc = subprocess.Popen(
                ["ssh", "-o", "StrictHostKeyChecking=no", "-o", "ServerAliveInterval=30", "-R", "80:127.0.0.1:5055", "nokey@localhost.run"],
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True
            )
            for line in iter(proc.stdout.readline, ""):
                m = re.search(r"https://[a-zA-Z0-9.-]+\.lhr\.life", line)
                if m:
                    tunnel_url = m.group(0)
                    print(f"[CampusRide Python Bridge] Mobile Tunnel Active: {tunnel_url}")
                    try:
                        req = urllib.request.Request(
                            "https://campusride-1-nt84.onrender.com/api/scanner/python-bridge",
                            data=json.dumps({"url": tunnel_url}).encode(),
                            headers={"Content-Type": "application/json"}
                        )
                        urllib.request.urlopen(req, timeout=10).read()
                        print("[CampusRide Python Bridge] Registered with Render for Mobile Phones!")
                    except Exception as re_err:
                        print("[CampusRide Python Bridge] Notice registering (retrying after deploy):", re_err)
            proc.wait()
        except Exception as e:
            print("[CampusRide Python Bridge] Tunnel notice:", e)
        time.sleep(5)

if __name__ == "__main__":
    threading.Thread(target=start_mobile_bridge_tunnel, daemon=True).start()
    app.run(host="127.0.0.1", port=5055, threaded=True)
