// CampusRide — Multi-lingual Localization System (English, Marathi, Hindi)
// Safe exact-phrase & dynamic-template DOM translator with original-English restoration

const DICTIONARY = {
  mr: {
    // Navigation & Common Actions
    "Back": "मागे",
    "Go Back": "मागे जा",
    "Home": "मुख्यपृष्ठ",
    "Desk": "डेस्क",
    "Scan": "स्कॅन",
    "Map": "नकाशा",
    "Directory": "निर्देशिका",
    "Logs": "नोंदी",
    "Contacts": "संपर्क",
    "Settings": "सेटिंग्ज",
    "Students": "विद्यार्थी",
    "Pass": "पास",
    "Access": "प्रवेश",
    "Staff": "कर्मचारी",
    "Transit Status": "प्रवास स्थिती",
    "Refresh": "रिफ्रेश",
    "Refresh List": "यादी रिफ्रेश करा",
    "Today": "आज",
    "All": "सर्व",
    "Drivers": "चालक",
    "Loading...": "लोड होत आहे...",
    "Loading logs...": "नोंदी लोड होत आहेत...",
    "Loading audit records...": "तपासणी नोंदी लोड होत आहेत...",
    "Sign In": "साइन इन करा",
    "Sign out": "बाहेर पडा",
    "Log In": "लॉगिन करा",
    "Log Out": "लॉग आउट",
    "Register": "नोंदणी करा",
    "Forgot?": "विसरलात?",
    "Verifying...": "पडताळणी करत आहे...",
    "Submitting...": "सादर करत आहे...",
    "Processing...": "प्रक्रिया सुरू आहे...",
    "Saving...": "जतन करत आहे...",
    "Save": "जतन करा",
    "Cancel": "रद्द करा",
    "Close": "बंद करा",
    "Delete": "हटवा",
    "Remove": "काढून टाका",
    "Change": "बदला",
    "Print": "प्रिंट",
    "Print Register": "नोंदवही प्रिंट करा",
    "Clear View Logs": "दिसणाऱ्या नोंदी पुसा",
    "Delete All Driver Logs": "सर्व चालक नोंदी हटवा",
    "Delete All Staff Logs": "सर्व कर्मचारी नोंदी हटवा",
    "Please Specify Role": "कृपया भूमिका निवडा",

    // Roles & Badges
    "CampusRide": "कॅम्पसराईड",
    "Secure Campus Transportation Management": "सुरक्षित कॅम्पस वाहतूक व्यवस्थापन",
    "Admin": "अॅडमिन",
    "Master Administrator": "मुख्य प्रशासक",
    "Staff (Gate)": "गेट कर्मचारी",
    "Campus Staff": "कॅम्पस कर्मचारी",
    "Gate Staff": "गेट कर्मचारी",
    "Driver": "चालक",
    "Transport Driver": "वाहतूक चालक",
    "Parent": "पालक",
    "Student Parent": "विद्यार्थी पालक",
    "Pending Staff": "प्रलंबित कर्मचारी",
    "Verified": "सत्यापित",
    "✓ Verified": "✓ सत्यापित",
    "Locked": "लॉक केलेले",
    "✓ Acquired & Locked": "✓ प्राप्त आणि लॉक केले",
    "Inside Campus": "कॅम्पसमध्ये",
    "Outside": "कॅम्पसबाहेर",
    "Active": "सक्रिय",
    "Pending": "प्रलंबित",
    "Approved": "मंजूर",
    "Rejected": "नाकारले",
    "ADMIN": "अॅडमिन",
    "SOS": "मदत",

    // Registration & Auth
    "New to CampusRide? Choose registration:": "कॅम्पसराईडवर नवीन आहात? नोंदणी निवडा:",
    "Gate Staff Onboarding": "गेट कर्मचारी नोंदणी",
    "Driver Registration": "चालक नोंदणी",
    "Parent Registration": "पालक नोंदणी",
    "Reset Password": "गुप्तशब्द रीसेट करा",
    "Full Name": "पूर्ण नाव",
    "Full Name (First and Last)": "पूर्ण नाव (पहिले नाव आणि आडनाव)",
    "Full Driver Name": "चालकाचे पूर्ण नाव",
    "Full Parent / Guardian Name": "पालकाचे पूर्ण नाव",
    "Email Address": "ईमेल पत्ता",
    "Account Username": "खाते वापरकर्तानाव",
    "Username": "वापरकर्तानाव",
    "Phone Number (10 Digits)": "फोन नंबर (१० अंक)",
    "Mobile Phone (10 Digits)": "मोबाईल फोन (१० अंक)",
    "Registered Phone Number": "नोंदणीकृत फोन नंबर",
    "Vehicle License Plate (e.g. __ __ __ ____)": "वाहन क्रमांक प्लेट",
    "Vehicle License Plate (Number)": "वाहन क्रमांक प्लेट",
    "Vehicle License Plate": "वाहन क्रमांक प्लेट",
    "Vehicle Type": "वाहनाचा प्रकार",
    "Password (Min 6 chars)": "गुप्तशब्द (किमान ६ अक्षरे)",
    "Password": "गुप्तशब्द",
    "Confirm Password": "गुप्तशब्द पुष्टी करा",
    "New Password": "नवीन गुप्तशब्द",
    "Account Password": "खात्याचा गुप्तशब्द",
    "Set New Password": "नवीन गुप्तशब्द सेट करा",
    "Enter new password": "नवीन गुप्तशब्द टाका",
    "Enter your account password": "तुमचा खात्याचा गुप्तशब्द टाका",
    "Enter new password (leave blank to keep current)": "नवीन गुप्तशब्द टाका (सध्याचा ठेवण्यासाठी रिकामे सोडा)",
    "Enter at least 4 characters": "किमान ४ अक्षरे टाका",
    "Toggle password visibility": "गुप्तशब्द दृश्यमानता बदला",
    "Update Password & Sign In": "गुप्तशब्द अपडेट करा आणि साइन इन करा",
    "Updating Password...": "गुप्तशब्द अपडेट करत आहे...",
    "Remember your password?": "तुमचा गुप्तशब्द लक्षात आहे का?",
    "Leave blank to keep your current password intact. Minimum 6 characters if changing.": "सध्याचा गुप्तशब्द कायम ठेवण्यासाठी रिकामे सोडा. बदलत असल्यास किमान ६ अक्षरे.",
    "Used for emergency contacts, SOS line, and password resets.": "आपत्कालीन संपर्क, SOS आणि गुप्तशब्द रीसेटसाठी वापरले जाते.",
    "Enter your registered phone number, account username, and choose your new password.": "तुमचा नोंदणीकृत फोन नंबर, वापरकर्तानाव आणि नवीन गुप्तशब्द टाका.",
    "Enter your account password to verify your identity and set a new 4-digit PIN.": "ओळख पटवण्यासाठी खात्याचा गुप्तशब्द टाका आणि नवीन ४-अंकी पिन सेट करा.",
    "All gate security staff & teachers share a single common account created by the Administrator. Please sign in with the username, password, and 4-digit PIN given by Admin.": "सर्व गेट सुरक्षा कर्मचारी व शिक्षक प्रशासकाने दिलेले सामायिक खाते वापरतात. कृपया प्रशासकाने दिलेले वापरकर्तानाव, गुप्तशब्द आणि ४-अंकी पिन वापरून साइन इन करा.",
    "Reset Security PIN": "सुरक्षा पिन रीसेट करा",
    "Forgot PIN?": "पिन विसरलात?",
    "New 4-Digit PIN": "नवीन ४-अंकी पिन",
    "Confirm PIN": "पिन पुष्टी करा",
    "Reset PIN & Sign In": "पिन रीसेट करा आणि साइन इन करा",
    "Toggle PIN visibility": "पिन दृश्यमानता बदला",
    "← Back to PIN Unlock": "← पिन अनलॉकवर परत जा",
    "← Back to Username & Password": "← वापरकर्तानाव आणि गुप्तशब्दावर परत जा",
    "🔒 Unlock with 4-Digit PIN instead": "🔒 त्याऐवजी ४-अंकी पिनने अनलॉक करा",
    "Sign In to Driver App": "चालक अॅपमध्ये साइन इन करा",
    "Sign In to Parent App": "पालक अॅपमध्ये साइन इन करा",
    "Sign In to Admin Console": "प्रशासक कक्षेत साइन इन करा",
    "Sign In to Gate Desk": "गेट डेस्कवर साइन इन करा",
    "Start Morning Journey": "सकाळचा प्रवास सुरू करा",
    "Start Afternoon Journey": "दुपारचा प्रवास सुरू करा",
    "Morning Journey Live": "सकाळचा प्रवास थेट",
    "Afternoon Journey Live": "दुपारचा प्रवास थेट",
    "Live Bus Location Map": "थेट बस स्थान नकाशा",
    "Live Driver Fleet Map": "थेट चालक नकाशा",
    "Waiting for Journey Start": "प्रवास सुरू होण्याची प्रतीक्षा",
    "Fit All Vans": "सर्व व्हॅन दाखवा",
    "Locate on Map": "नकाशावर पहा",
    "4-Digit PIN": "४-अंकी पिन",
    "Remember me": "लक्षात ठेवा",
    "Send OTP": "OTP पाठवा",
    "Resend OTP": "OTP पुन्हा पाठवा",
    "Verify Code": "कोड सत्यापित करा",
    "Enter 6-Digit Email OTP:": "६-अंकी ईमेल OTP टाका:",
    "Submit Request for Approval": "मंजुरीसाठी विनंती सादर करा",
    "Complete Driver Registration": "चालक नोंदणी पूर्ण करा",
    "Create Parent Account": "पालक खाते तयार करा",
    "Already have an account?": "आधीच खाते आहे का?",
    "Already registered?": "आधीच नोंदणी झाली आहे का?",
    "Return to Login": "लॉगिनवर परत जा",
    "Automatic Live Pickup GPS": "स्वयंचलित थेट GPS स्थान",
    "Live Pickup Location (Automatic)": "थेट पिकअप स्थान (स्वयंचलित)",

    // Driver Console & Trip Selector
    "Driver Console": "चालक कक्ष",
    "Select Your Trip": "तुमचा प्रवास निवडा",
    "Choose Morning or Afternoon trip to open student pickup and drop controls": "विद्यार्थ्यांच्या पिकअप आणि ड्रॉपसाठी सकाळ किंवा दुपारचा प्रवास निवडा",
    "Morning Trip": "सकाळचा प्रवास",
    "Afternoon Trip": "दुपारचा प्रवास",
    "Pick Up from Home → Drop at School": "घरातून पिकअप → शाळेत ड्रॉप",
    "Pick Up from School → Drop at Home": "शाळेतून पिकअप → घरी ड्रॉप",
    "Morning (Home → School)": "सकाळ (घर → शाळा)",
    "Afternoon (School → Home)": "दुपार (शाळा → घर)",
    "Morning: Home → School": "सकाळ: घर → शाळा",
    "Afternoon: School → Home": "दुपार: शाळा → घर",
    "Morning Trip: Pick Up from Home → Drop at School": "सकाळचा प्रवास: घरातून पिकअप → शाळेत ड्रॉप",
    "Afternoon Trip: Pick Up from School → Drop at Home": "दुपारचा प्रवास: शाळेतून पिकअप → घरी ड्रॉप",
    "Pick Up (Home)": "पिकअप (घर)",
    "Drop at School": "शाळेत ड्रॉप",
    "Pick Up (School)": "पिकअप (शाळा)",
    "Drop at Home": "घरी ड्रॉप",
    "On Van": "व्हॅनमध्ये आहे",
    "Pick Up First": "आधी पिकअप करा",
    "WAITING": "प्रतीक्षेत",
    "ABSENT TODAY": "आज गैरहजर",
    "🚫 Absent Today": "🚫 आज गैरहजर",
    "✓ Absent (Undo)": "✓ गैरहजर (रद्द करा)",
    "Reached School — No Students On Van Yet": "शाळेत पोहोचला — व्हॅनमध्ये विद्यार्थी नाहीत",
    "All Present Students Already On Van": "सर्व उपस्थित विद्यार्थी व्हॅनमध्ये आहेत",
    "Assigned": "नेमलेले",
    "Total": "एकूण",
    "Picked Up": "पिकअप झाले",
    "Dropped": "ड्रॉप झाले",
    "Dropped Off": "ड्रॉप झाले",
    "Gate Pass QR": "गेट पास QR",
    "Show Gate Pass QR": "गेट पास QR दाखवा",
    "ASSIGNED VEHICLE": "नेमलेले वाहन",
    "No students assigned yet": "अद्याप कोणताही विद्यार्थी नेमलेला नाही",
    "No matching students found": "जुळणारा विद्यार्थी सापडला नाही",
    "Try a different name or clear the search box.": "वेगळे नाव शोधा किंवा शोध रिकामा करा.",
    "Search child name or address...": "विद्यार्थ्याचे नाव किंवा पत्ता शोधा...",
    "Search child in your van by name or address...": "व्हॅनमधील विद्यार्थ्याचे नाव किंवा पत्ता शोधा...",

    // Parent Dashboard
    "Student Pickup & Drop Board": "विद्यार्थी पिकअप आणि ड्रॉप फलक",
    "Child picked up & dropped updates": "मुलाचे पिकअप आणि ड्रॉप अपडेट्स",
    "Campus Gate Activity Board": "कॅम्पस गेट हालचाल फलक",
    "Campus Security Gate Activity": "कॅम्पस सुरक्षा गेट हालचाली",
    "Security gate entry & exit records": "सुरक्षा गेट प्रवेश आणि निर्गमन नोंदी",
    "Assigned Students": "नोंदवलेले विद्यार्थी",
    "+ Add Student": "+ विद्यार्थी जोडा",
    "Add Student": "विद्यार्थी जोडा",
    "Save Student": "विद्यार्थी जतन करा",
    "Student Full Name": "विद्यार्थ्याचे पूर्ण नाव",
    "No Van Selected": "व्हॅन निवडलेली नाही",
    "No Van Assigned": "व्हॅन नेमलेली नाही",
    "NO VAN ASSIGNED YET": "अद्याप व्हॅन नेमलेली नाही",
    "Child Picked Up": "मुलाला पिकअप केले",
    "CHILD PICKED UP • IN TRANSIT": "मुलाला पिकअप केले • प्रवासात",
    "Van Inside Campus": "व्हॅन कॅम्पसमध्ये आहे",
    "VAN INSIDE CAMPUS": "व्हॅन कॅम्पसच्या आत आहे",
    "Waiting / Safe": "प्रतीक्षेत / सुरक्षित",
    "SAFE & WAITING": "सुरक्षित आणि प्रतीक्षेत",
    "Safe Transit": "सुरक्षित प्रवास",
    "Student Pickup & Drop Monitor": "विद्यार्थी पिकअप व ड्रॉप देखरेख",
    "Waiting for Next Pickup / Drop": "पुढील पिकअप / ड्रॉपची प्रतीक्षा",
    "You will see instant updates here when the driver marks your child Picked Up or Dropped.": "चालकाने पिकअप किंवा ड्रॉप नोंदवताच येथे माहिती दिसेल.",
    "No pickup or drop notifications yet.": "अद्याप पिकअप किंवा ड्रॉप सूचना नाहीत.",
    "No pickup or drop updates recorded yet.": "अद्याप पिकअप किंवा ड्रॉप नोंदी नाहीत.",
    "No gate entry or exit records yet.": "अद्याप गेट प्रवेश किंवा निर्गमन नोंदी नाहीत.",
    "PICKED UP (HOME)": "पिकअप (घरून)",
    "PICKED UP (SCHOOL)": "पिकअप (शाळेतून)",
    "PICKED UP": "पिकअप झाले",
    "DROPPED AT SCHOOL": "शाळेत ड्रॉप झाले",
    "DROPPED AT HOME": "घरी ड्रॉप झाले",
    "DROPPED OFF": "ड्रॉप झाले",
    "Picked Up from Home": "घरातून पिकअप",
    "Picked Up from School": "शाळेतून पिकअप",
    "Dropped at School": "शाळेत सोडले",
    "Dropped at Home": "घरी सोडले",
    "On Van (From School)": "व्हॅनमध्ये (शाळेतून)",
    "On Van (From Home)": "व्हॅनमध्ये (घरातून)",
    "Waiting Pickup": "पिकअपची प्रतीक्षा",
    "Waiting": "प्रतीक्षेत",
    "GATE ENTRY": "गेट प्रवेश",
    "GATE EXIT": "गेट निर्गमन",
    "Allow Phone Alerts for Your Child": "मुलासाठी फोन सूचना सुरू करा",
    "Enable Alerts": "सूचना सुरू करा",
    "Enable Notifications": "सूचना सुरू करा",
    "Turn On Phone Alerts (Even When App Is Closed)": "फोन सूचना सुरू करा (अॅप बंद असतानाही)",
    "Phone Lock-Screen Alerts Active": "फोन लॉक-स्क्रीन सूचना सक्रिय आहेत",
    "Android Push Alerts Connected": "अँड्रॉइड पुश सूचना जोडलेल्या आहेत",
    "App Notifications Enabled": "अॅप सूचना सुरू आहेत",
    "Test Alert": "चाचणी सूचना",
    "Retry": "पुन्हा प्रयत्न करा",
    "My Children": "माझी मुले",

    // Gate Operations, Scanner, Logs, Directory & Admin
    "Gate Operations Center": "गेट ऑपरेशन्स केंद्र",
    "Today at Gate": "आज गेटवर",
    "Gate Activity Today": "आजच्या गेट हालचाली",
    "Scan Gate QR Pass": "गेट QR पास स्कॅन करा",
    "Record Van & Staff Entry / Exit": "व्हॅन आणि कर्मचारी प्रवेश/निर्गमन नोंदवा",
    "Info Scanner": "माहिती स्कॅनर",
    "Info QR Scanner": "माहिती QR स्कॅनर",
    "Check van status": "व्हॅन स्थिती तपासा",
    "Working Staff": "कार्यरत कर्मचारी",
    "Working Staffs": "कार्यरत कर्मचारी",
    "Gate operators": "गेट ऑपरेटर",
    "Daily Register": "दैनिक नोंदवही",
    "Full audit logs": "संपूर्ण नोंदी",
    "Recent Gate Activity": "अलीकडील गेट हालचाली",
    "Recent Activity Stream": "अलीकडील हालचाली",
    "See All →": "सर्व पहा →",
    "View Complete Register →": "संपूर्ण नोंदवही पहा →",
    "Pass Scanner": "पास स्कॅनर",
    "Daily Log Register": "दैनिक नोंदवही",
    "Driver Logs": "चालक नोंदी",
    "Staff Logs": "कर्मचारी नोंदी",
    "Campus Directory": "कॅम्पस निर्देशिका",
    "Campus Directories": "कॅम्पस संपर्क निर्देशिका",
    "Parents": "पालक",
    "In Campus": "कॅम्पसमध्ये",
    "Inside": "आत",
    "Entries": "प्रवेश",
    "Exits": "निर्गमन",
    "Gate Entries": "गेट प्रवेश",
    "Gate Exits": "गेट निर्गमन",
    "Total Entries": "एकूण प्रवेश",
    "Total Exits": "एकूण निर्गमन",
    "Staff In Campus": "कॅम्पसमधील कर्मचारी",
    "Vans In Campus": "कॅम्पसमधील व्हॅन",
    "No logs found for this date.": "या तारखेसाठी नोंदी सापडल्या नाहीत.",
    "System Administrator Console": "प्रणाली प्रशासक नियंत्रण कक्ष",
    "Staff & Devices": "कर्मचारी व डिव्हाइस",
    "Gate": "गेट",
    "Trips": "फेऱ्या",

    // Settings
    "Settings & Preferences": "सेटिंग्ज आणि प्राधान्ये",
    "Configure language, visual theme, pickup location, and account profile.": "भाषा, थीम, पिकअप स्थान आणि खाते सेटिंग्ज बदला.",
    "Language / भाषा": "भाषा / Language",
    "Profile & Security Settings": "प्रोफाइल आणि सुरक्षा सेटिंग्ज",
    "Staff Account Information": "कर्मचारी खाते माहिती",
    "Managed by System Administrator": "प्रशासकाद्वारे नियंत्रित",
    "Staff account details, password, 4-digit PIN, and account deletion are controlled exclusively by the Administrator.": "कर्मचारी खात्याचा तपशील, गुप्तशब्द, पिन आणि खाते हटवणे फक्त प्रशासकाद्वारे केले जाते.",
    "Display Name": "प्रदर्शित नाव",
    "Cannot be changed": "बदलता येत नाही",
    "Change Password (Optional)": "गुप्तशब्द बदला (ऐच्छिक)",
    "Save Profile Changes": "प्रोफाइल बदल जतन करा",
    "Home Pickup Address & Location": "घरचा पिकअप पत्ता आणि स्थान",
    "Pickup Address": "पिकअप पत्ता",
    "Re-Detect Live GPS Location": "थेट GPS पुन्हा शोधा",
    "Save Location Changes": "स्थान बदल जतन करा",
    "Danger Zone — Delete Account": "खाते हटवा (सावधान)",
    "Permanently Delete My Account": "माझे खाते कायमचे हटवा",
    "Download CampusRide App?": "कॅम्पसराईड अॅप डाउनलोड करायचे का?",
    "Want to download the CampusRide mobile app for faster access and instant alerts?": "जलद वापरासाठी आणि त्वरित सूचनांसाठी कॅम्पसराईड मोबाइल अॅप डाउनलोड करायचे का?",
    "Yes, Download": "होय, डाउनलोड करा",
    "No, Stay Here": "नाही, ब्राउझरमध्ये रहा",

    // Campus Directory, Print QRs, Driver & Live Map UI
    "Browse registered Parents, transport Drivers, and personally added Staff passes.": "नोंदणीकृत पालक, वाहतूक चालक आणि वैयक्तिकरित्या जोडलेले कर्मचारी पास पहा.",
    "Parents": "पालक",
    "👨‍👩‍👧 Parents": "👨‍👩‍👧 पालक",
    "🚌 Drivers": "🚌 चालक",
    "👔 Staff": "👔 कर्मचारी",
    "Registered Transport Drivers": "नोंदणीकृत वाहतूक चालक",
    "🚌 Registered Transport Drivers": "🚌 नोंदणीकृत वाहतूक चालक",
    "Drivers are automatically added with sequential Van names upon account creation.": "खाते तयार केल्यावर चालक अनुक्रमिक व्हॅन नावांसह आपोआप जोडले जातात.",
    "Print All Driver QRs": "सर्व चालक QR प्रिंट करा",
    "Print All Staff QRs": "सर्व कर्मचारी QR प्रिंट करा",
    "Print All Parent QRs": "सर्व पालक QR प्रिंट करा",
    "Search driver by name, phone number, or van plate...": "नाव, फोन नंबर किंवा व्हॅन नंबरनुसार चालक शोधा...",
    "Search parent by name, phone, child, or van...": "नाव, फोन, विद्यार्थी किंवा व्हॅननुसार पालक शोधा...",
    "Search staff by name, pass ID, or phone...": "नाव, पास आयडी किंवा फोननुसार कर्मचारी शोधा...",
    "4-WHEELER VAN": "४-चाकी व्हॅन",
    "🚌 4-WHEELER VAN": "🚌 ४-चाकी व्हॅन",
    "📞 Call": "📞 कॉल करा",
    "Call": "कॉल करा",
    "🎟️ Pass QR": "🎟️ पास QR",
    "Pass QR": "पास QR",
    "ℹ️ Info QR": "ℹ️ माहिती QR",
    "Info QR": "माहिती QR",
    "Joined Students in Van": "व्हॅनमध्ये सामील विद्यार्थी",
    "👶 Joined Students in Van": "👶 व्हॅनमध्ये सामील विद्यार्थी",
    "Search student name...": "विद्यार्थ्याचे नाव शोधा...",
    "Start Morning Journey": "सकाळचा प्रवास सुरू करा",
    "Start Afternoon Journey": "दुपारचा प्रवास सुरू करा",
    "Morning Journey Live": "सकाळचा प्रवास थेट सुरू आहे",
    "Afternoon Journey Live": "दुपारचा प्रवास थेट सुरू आहे",
    "⏹ End Journey": "⏹ प्रवास थांबवा",
    "Morning Trip": "सकाळची फेरी",
    "Afternoon Trip": "दुपारची फेरी",
    "Live Driver Fleet Map": "थेट चालक फ्लीट नकाशा",
    "Live Van Location Tracker": "थेट व्हॅन स्थान ट्रॅकर",
    "Show Gate Pass QR": "गेट पास QR दाखवा",
    // StaffHome, Scanner, Directory, Map, Van Requests
    "Scan driver and staff pass QRs with auto-alternation check.": "स्वयंचलित तपासणीसह चालक आणि कर्मचारी पास QR स्कॅन करा.",
    "Scan driver info QR to verify if van arrived, left, or not yet entered.": "व्हॅन आली, गेली किंवा अजून आली नाही हे तपासण्यासाठी चालक माहिती QR स्कॅन करा.",
    "View real-time GPS location of every driver & transit van on the campus map.": "कॅम्पस नकाशावर प्रत्येक चालक आणि व्हॅनचे थेट GPS स्थान पहा.",
    "Separated audit logs for Drivers & Staff (Entry/Exit and Journeys).": "चालक आणि कर्मचाऱ्यांसाठी स्वतंत्र नोंदी (प्रवेश/निर्गमन आणि प्रवास).",
    "Live GPS": "थेट GPS",
    "LIVE GPS": "थेट GPS",
    "TIME": "वेळ",
    "ENTITY": "प्रकार",
    "NAME": "नाव",
    "EVENT": "घटना",
    "GATE / OPERATOR": "गेट / ऑपरेटर",
    "ENTRY": "प्रवेश",
    "EXIT": "निर्गमन",
    "Campus Staff Desk": "कॅम्पस कर्मचारी डेस्क",
    "Switch Cam": "कॅमेरा बदला",
    "Skip Alarm: ON": "स्किप अलार्म: चालू",
    "Skip Alarm: OFF": "स्किप अलार्म: बंद",
    "Pause": "थांबवा",
    "Resume": "पुन्हा सुरू करा",
    "Camera:": "कॅमेरा:",
    "Works at any tilt angle & glossy/reflective cards • Use ⚡ Auto for non-stop Entry & Exit": "कोणत्याही कोनात काम करते • अखंड प्रवेश आणि निर्गमनासाठी ⚡ ऑटो वापरा",
    "Manual Entry / Exit": "मॅन्युअल प्रवेश / निर्गमन",
    "Mark Entry": "प्रवेश नोंदवा",
    "Mark Exit": "निर्गमन नोंदवा",
    "Directions": "दिशा",
    "Call": "कॉल",
    "Address:": "पत्ता:",
    "Not set yet": "अजून सेट केलेला नाही",
    "Exact GPS Pin Saved": "अचूक GPS पिन जतन केले आहे",
    "Recenter": "पुन्हा केंद्रित करा",
    "🎯 Recenter": "🎯 पुन्हा केंद्रित करा",
    "Fit All Vans": "सर्व व्हॅन पहा",
    "🌐 Fit All Vans": "🌐 सर्व व्हॅन पहा",
    "Streets": "रस्ते",
    "🗺️ Streets": "🗺️ रस्ते",
    "Satellite": "सॅटेलाइट",
    "🛰️ Satellite": "🛰️ सॅटेलाइट",
    "Bhavans School": "भवन्स शाळा",
    "🏫 Bhavans School": "🏫 भवन्स शाळा",
    "Van Requests": "व्हॅन विनंत्या",
    "Requests": "विनंत्या",
    "Journey & Gate Alerts": "प्रवास आणि गेट सूचना",
    "Van Ride Requests Board": "व्हॅन राइड विनंती फलक",
    "Live status across all campus van drivers": "सर्व कॅम्पस व्हॅन चालकांमधील थेट स्थिती",
    "Parent Van Requests": "पालक व्हॅन विनंत्या",
    "Approve to add student to your van, or decline": "तुमच्या व्हॅनमध्ये विद्यार्थी जोडण्यासाठी मंजूर करा किंवा नाकारा",
    "✓ Approve": "✓ मंजूर करा",
    "✕ Decline": "✕ नाकारा",
    "View Location": "स्थान पहा",
    "🗺️ View Location": "🗺️ स्थान पहा",
    "Not Decided Van? Send Request to All Drivers": "व्हॅन ठरली नाही? सर्व चालकांना विनंती पाठवा",
    "Not decided van yet?": "अजून व्हॅन ठरली नाही का?",
    "Navigate": "नेव्हिगेट करा",
    "Download PC App": "PC अ‍ॅप डाउनलोड करा",
    "Browse registered Parents, transport Drivers, and personally added Staff passes.": "नोंदणीकृत पालक, वाहतूक चालक आणि कर्मचारी पास पहा.",
    "Parents self-registered via account registration with student pickup details.": "विद्यार्थी पिकअप तपशीलांसह स्वतः नोंदणी केलेले पालक.",
    "Drivers are automatically added with sequential Van names upon account creation.": "खाते तयार केल्यावर चालकांची नावे आपोआप क्रमाने जोडली जातात.",
    "Assigned Van:": "नेमलेली व्हॅन:",
    "Unassigned": "नेमलेली नाही",
    "Child:": "मूल:",
    "Parent": "पालक",
    "Gate Pass QR": "गेट पास QR",
    "Journey & Transit Alerts": "प्रवास आणि वाहतूक सूचना",
    "Trip start, campus arrival & departure updates": "प्रवास सुरू, कॅम्पस आगमन आणि निर्गमन सूचना",
    "Student Transit Monitor": "विद्यार्थी वाहतूक मॉनिटर",
    "No journey or transit alerts yet.": "अजून कोणतीही प्रवास सूचना नाही.",
    "Absent Today": "आज गैरहजर",
    "🏖️ Absent Today": "🏖️ आज गैरहजर",
    "✓ Absent (Undo)": "✓ गैरहजर (रद्द करा)",
    "✓ Absent Today (Undo)": "✓ आज गैरहजर (रद्द करा)"
  },

  hi: {
    // Navigation & Common Actions
    "Back": "वापस",
    "Go Back": "वापस जाएं",
    "Home": "होम",
    "Desk": "डेस्क",
    "Scan": "स्कैन",
    "Map": "मैप",
    "Directory": "निर्देशिका",
    "Logs": "लॉग",
    "Contacts": "संपर्क",
    "Settings": "सेटिंग्स",
    "Students": "छात्र",
    "Pass": "पास",
    "Access": "एक्सेस",
    "Staff": "कर्मचारी",
    "Transit Status": "यात्रा स्थिति",
    "Refresh": "रीफ्रेश",
    "Refresh List": "सूची रीफ्रेश करें",
    "Today": "आज",
    "All": "सभी",
    "Drivers": "ड्राइवर",
    "Loading...": "लोड हो रहा है...",
    "Loading logs...": "लॉग लोड हो रहे हैं...",
    "Loading audit records...": "ऑडिट रिकॉर्ड लोड हो रहे हैं...",
    "Sign In": "साइन इन करें",
    "Sign out": "लॉग आउट",
    "Log In": "लॉग इन करें",
    "Log Out": "लॉग आउट",
    "Register": "पंजीकरण करें",
    "Forgot?": "भूल गए?",
    "Verifying...": "सत्यापित कर रहे हैं...",
    "Submitting...": "जमा कर रहे हैं...",
    "Processing...": "प्रक्रिया जारी है...",
    "Saving...": "सहेज रहे हैं...",
    "Save": "सहेजें",
    "Cancel": "रद्द करें",
    "Close": "बंद करें",
    "Delete": "हटाएं",
    "Remove": "हटाएं",
    "Change": "बदलें",
    "Print": "प्रिंट",
    "Print Register": "रजिस्टर प्रिंट करें",
    "Clear View Logs": "दिख रहे लॉग साफ करें",
    "Delete All Driver Logs": "सभी ड्राइवर लॉग हटाएं",
    "Delete All Staff Logs": "सभी कर्मचारी लॉग हटाएं",
    "Please Specify Role": "कृपया भूमिका चुनें",

    // Roles & Badges
    "CampusRide": "कैम्पसराइड",
    "Secure Campus Transportation Management": "सुरक्षित परिसर परिवहन प्रबंधन",
    "Admin": "एडमिन",
    "Master Administrator": "मुख्य प्रशासक",
    "Staff (Gate)": "गेट कर्मचारी",
    "Campus Staff": "परिसर कर्मचारी",
    "Gate Staff": "गेट कर्मचारी",
    "Driver": "ड्राइवर",
    "Transport Driver": "परिवहन ड्राइवर",
    "Parent": "अभिभावक",
    "Student Parent": "छात्र अभिभावक",
    "Pending Staff": "लंबित कर्मचारी",
    "Verified": "सत्यापित",
    "✓ Verified": "✓ सत्यापित",
    "Locked": "लॉक",
    "✓ Acquired & Locked": "✓ प्राप्त एवं लॉक",
    "Inside Campus": "परिसर के अंदर",
    "Outside": "परिसर के बाहर",
    "Active": "सक्रिय",
    "Pending": "लंबित",
    "Approved": "स्वीकृत",
    "Rejected": "अस्वीकृत",
    "ADMIN": "एडमिन",
    "SOS": "आपातकाल",

    // Registration & Auth
    "New to CampusRide? Choose registration:": "कैम्पसराइड पर नए हैं? पंजीकरण चुनें:",
    "Gate Staff Onboarding": "गेट कर्मचारी पंजीकरण",
    "Driver Registration": "ड्राइवर पंजीकरण",
    "Parent Registration": "अभिभावक पंजीकरण",
    "Reset Password": "कूटशब्द रीसेट करें",
    "Full Name": "पूरा नाम",
    "Full Name (First and Last)": "पूरा नाम (पहला एवं अंतिम नाम)",
    "Full Driver Name": "ड्राइवर का पूरा नाम",
    "Full Parent / Guardian Name": "अभिभावक का पूरा नाम",
    "Email Address": "ईमेल पता",
    "Account Username": "खाता यूज़रनेम",
    "Username": "यूज़रनेम",
    "Phone Number (10 Digits)": "फ़ोन नंबर (10 अंक)",
    "Mobile Phone (10 Digits)": "मोबाइल फ़ोन (10 अंक)",
    "Registered Phone Number": "पंजीकृत फ़ोन नंबर",
    "Vehicle License Plate (e.g. __ __ __ ____)": "वाहन नंबर प्लेट",
    "Vehicle License Plate (Number)": "वाहन नंबर प्लेट",
    "Vehicle License Plate": "वाहन नंबर प्लेट",
    "Vehicle Type": "वाहन का प्रकार",
    "Password (Min 6 chars)": "कूटशब्द (न्यूनतम 6 अक्षर)",
    "Password": "कूटशब्द",
    "Confirm Password": "कूटशब्द की पुष्टि करें",
    "New Password": "नया कूटशब्द",
    "Account Password": "खाता कूटशब्द",
    "Set New Password": "नया कूटशब्द सेट करें",
    "Enter new password": "नया कूटशब्द दर्ज करें",
    "Enter your account password": "अपना खाता कूटशब्द दर्ज करें",
    "Enter new password (leave blank to keep current)": "नया कूटशब्द दर्ज करें (मौजूदा रखने के लिए खाली छोड़ें)",
    "Enter at least 4 characters": "कम से कम 4 अक्षर दर्ज करें",
    "Toggle password visibility": "कूटशब्द दृश्यता बदलें",
    "Update Password & Sign In": "कूटशब्द अपडेट करें और साइन इन करें",
    "Updating Password...": "कूटशब्द अपडेट हो रहा है...",
    "Remember your password?": "क्या आपको अपना कूटशब्द याद है?",
    "Leave blank to keep your current password intact. Minimum 6 characters if changing.": "मौजूदा कूटशब्द रखने के लिए खाली छोड़ें। बदलने पर न्यूनतम 6 अक्षर आवश्यक हैं।",
    "Used for emergency contacts, SOS line, and password resets.": "आपातकालीन संपर्क, SOS और कूटशब्द रीसेट के लिए उपयोग किया जाता है।",
    "Enter your registered phone number, account username, and choose your new password.": "अपना पंजीकृत फ़ोन नंबर, यूज़रनेम और नया कूटशब्द दर्ज करें।",
    "Enter your account password to verify your identity and set a new 4-digit PIN.": "पहचान सत्यापित करने के लिए अपना खाता कूटशब्द दर्ज करें और नया 4-अंकीय पिन सेट करें।",
    "All gate security staff & teachers share a single common account created by the Administrator. Please sign in with the username, password, and 4-digit PIN given by Admin.": "सभी गेट सुरक्षा कर्मचारी व शिक्षक व्यवस्थापक द्वारा बनाए गए साझा खाते का उपयोग करते हैं। कृपया दिया गया यूज़रनेम, कूटशब्द और 4-अंकीय पिन दर्ज करें।",
    "Reset Security PIN": "सुरक्षा पिन रीसेट करें",
    "Forgot PIN?": "पिन भूल गए?",
    "New 4-Digit PIN": "नया 4-अंकीय पिन",
    "Confirm PIN": "पिन की पुष्टि करें",
    "Reset PIN & Sign In": "पिन रीसेट करें और साइन इन करें",
    "Toggle PIN visibility": "पिन दृश्यता बदलें",
    "← Back to PIN Unlock": "← पिन अनलॉक पर वापस जाएं",
    "← Back to Username & Password": "← यूज़रनेम और कूटशब्द पर वापस जाएं",
    "🔒 Unlock with 4-Digit PIN instead": "🔒 इसके बजाय 4-अंकीय पिन से अनलॉक करें",
    "Sign In to Driver App": "ड्राइवर ऐप में साइन इन करें",
    "Sign In to Parent App": "अभिभावक ऐप में साइन इन करें",
    "Sign In to Admin Console": "एडमिन कंसोल में साइन इन करें",
    "Sign In to Gate Desk": "गेट डेस्क पर साइन इन करें",
    "Start Morning Journey": "सुबह की यात्रा शुरू करें",
    "Start Afternoon Journey": "दोपहर की यात्रा शुरू करें",
    "Morning Journey Live": "सुबह की यात्रा लाइव",
    "Afternoon Journey Live": "दोपहर की यात्रा लाइव",
    "Live Bus Location Map": "लाइव बस लोकेशन मैप",
    "Live Driver Fleet Map": "लाइव ड्राइवर मैप",
    "Waiting for Journey Start": "यात्रा शुरू होने की प्रतीक्षा",
    "Fit All Vans": "सभी वैन देखें",
    "Locate on Map": "मैप पर देखें",
    "4-Digit PIN": "4-अंकीय पिन",
    "Remember me": "मुझे याद रखें",
    "Send OTP": "OTP भेजें",
    "Resend OTP": "OTP पुनः भेजें",
    "Verify Code": "कोड सत्यापित करें",
    "Enter 6-Digit Email OTP:": "6-अंकीय ईमेल OTP दर्ज करें:",
    "Submit Request for Approval": "स्वीकृति के लिए अनुरोध भेजें",
    "Complete Driver Registration": "ड्राइवर पंजीकरण पूरा करें",
    "Create Parent Account": "अभिभावक खाता बनाएं",
    "Already have an account?": "क्या पहले से खाता है?",
    "Already registered?": "क्या पहले से पंजीकृत हैं?",
    "Return to Login": "लॉगिन पर वापस जाएं",
    "Automatic Live Pickup GPS": "स्वचालित लाइव पिकअप GPS",
    "Live Pickup Location (Automatic)": "लाइव पिकअप स्थान (स्वचालित)",

    // Driver Console & Trip Selector
    "Driver Console": "ड्राइवर कंसोल",
    "Select Your Trip": "अपनी यात्रा चुनें",
    "Choose Morning or Afternoon trip to open student pickup and drop controls": "छात्रों के पिकअप और ड्रॉप विकल्प खोलने के लिए सुबह या दोपहर चुनें",
    "Morning Trip": "सुबह की यात्रा",
    "Afternoon Trip": "दोपहर की यात्रा",
    "Pick Up from Home → Drop at School": "घर से पिकअप → स्कूल में ड्रॉप",
    "Pick Up from School → Drop at Home": "स्कूल से पिकअप → घर पर ड्रॉप",
    "Morning (Home → School)": "सुबह (घर → स्कूल)",
    "Afternoon (School → Home)": "दोपहर (स्कूल → घर)",
    "Morning: Home → School": "सुबह: घर → स्कूल",
    "Afternoon: School → Home": "दोपहर: स्कूल → घर",
    "Morning Trip: Pick Up from Home → Drop at School": "सुबह की यात्रा: घर से पिकअप → स्कूल में ड्रॉप",
    "Afternoon Trip: Pick Up from School → Drop at Home": "दोपहर की यात्रा: स्कूल से पिकअप → घर पर ड्रॉप",
    "Pick Up (Home)": "पिकअप (घर)",
    "Drop at School": "स्कूल में ड्रॉप",
    "Pick Up (School)": "पिकअप (स्कूल)",
    "Drop at Home": "घर पर ड्रॉप",
    "On Van": "वैन में है",
    "Pick Up First": "पहले पिकअप करें",
    "WAITING": "प्रतीक्षारत",
    "ABSENT TODAY": "आज अनुपस्थित",
    "🚫 Absent Today": "🚫 आज अनुपस्थित",
    "✓ Absent (Undo)": "✓ अनुपस्थित (हटाएं)",
    "Reached School — No Students On Van Yet": "स्कूल पहुँचे — वैन में कोई छात्र नहीं",
    "All Present Students Already On Van": "सभी उपस्थित छात्र वैन में हैं",
    "Assigned": "आवंटित",
    "Total": "कुल",
    "Picked Up": "पिकअप हुए",
    "Dropped": "ड्रॉप हुए",
    "Dropped Off": "ड्रॉप हुए",
    "Gate Pass QR": "गेट पास QR",
    "Show Gate Pass QR": "गेट पास QR दिखाएं",
    "ASSIGNED VEHICLE": "आवंटित वाहन",
    "No students assigned yet": "अभी कोई छात्र आवंटित नहीं है",
    "No matching students found": "कोई मिलता हुआ छात्र नहीं मिला",
    "Try a different name or clear the search box.": "कोई अन्य नाम खोजें या खोज बॉक्स साफ करें।",
    "Search child name or address...": "बच्चे का नाम या पता खोजें...",
    "Search child in your van by name or address...": "वैन में बच्चे का नाम या पता खोजें...",

    // Parent Dashboard
    "Student Pickup & Drop Board": "छात्र पिकअप एवं ड्रॉप बोर्ड",
    "Child picked up & dropped updates": "बच्चे के पिकअप और ड्रॉप अपडेट",
    "Campus Gate Activity Board": "परिसर गेट गतिविधि बोर्ड",
    "Campus Security Gate Activity": "परिसर सुरक्षा गेट गतिविधि",
    "Security gate entry & exit records": "सुरक्षा गेट प्रवेश एवं निकास रिकॉर्ड",
    "Assigned Students": "पंजीकृत छात्र",
    "+ Add Student": "+ छात्र जोड़ें",
    "Add Student": "छात्र जोड़ें",
    "Save Student": "छात्र सहेजें",
    "Student Full Name": "छात्र का पूरा नाम",
    "No Van Selected": "कोई वैन चयनित नहीं",
    "No Van Assigned": "कोई वैन आवंटित नहीं",
    "NO VAN ASSIGNED YET": "अभी कोई वैन आवंटित नहीं",
    "Child Picked Up": "बच्चा पिकअप हुआ",
    "CHILD PICKED UP • IN TRANSIT": "बच्चा पिकअप हुआ • रास्ते में",
    "Van Inside Campus": "वैन परिसर के अंदर है",
    "VAN INSIDE CAMPUS": "वैन परिसर के अंदर है",
    "Waiting / Safe": "प्रतीक्षारत / सुरक्षित",
    "SAFE & WAITING": "सुरक्षित एवं प्रतीक्षारत",
    "Safe Transit": "सुरक्षित यात्रा",
    "Student Pickup & Drop Monitor": "छात्र पिकअप व ड्रॉप मॉनिटर",
    "Waiting for Next Pickup / Drop": "अगले पिकअप / ड्रॉप की प्रतीक्षा",
    "You will see instant updates here when the driver marks your child Picked Up or Dropped.": "ड्राइवर द्वारा पिकअप या ड्रॉप चिह्नित करते ही यहाँ तुरंत अपडेट दिखेगा।",
    "No pickup or drop notifications yet.": "अभी कोई पिकअप या ड्रॉप सूचना नहीं है।",
    "No pickup or drop updates recorded yet.": "अभी कोई पिकअप या ड्रॉप रिकॉर्ड नहीं है।",
    "No gate entry or exit records yet.": "अभी कोई गेट प्रवेश या निकास रिकॉर्ड नहीं है।",
    "PICKED UP (HOME)": "पिकअप (घर से)",
    "PICKED UP (SCHOOL)": "पिकअप (स्कूल से)",
    "PICKED UP": "पिकअप हुआ",
    "DROPPED AT SCHOOL": "स्कूल में ड्रॉप",
    "DROPPED AT HOME": "घर पर ड्रॉप",
    "DROPPED OFF": "ड्रॉप हुआ",
    "Picked Up from Home": "घर से पिकअप",
    "Picked Up from School": "स्कूल से पिकअप",
    "Dropped at School": "स्कूल में छोड़ा",
    "Dropped at Home": "घर पर छोड़ा",
    "On Van (From School)": "वैन में (स्कूल से)",
    "On Van (From Home)": "वैन में (घर से)",
    "Waiting Pickup": "पिकअप की प्रतीक्षा",
    "Waiting": "प्रतीक्षारत",
    "GATE ENTRY": "गेट प्रवेश",
    "GATE EXIT": "गेट निकास",
    "Allow Phone Alerts for Your Child": "बच्चे के लिए फ़ोन अलर्ट चालू करें",
    "Enable Alerts": "अलर्ट चालू करें",
    "Enable Notifications": "सूचनाएं चालू करें",
    "Turn On Phone Alerts (Even When App Is Closed)": "फ़ोन अलर्ट चालू करें (ऐप बंद होने पर भी)",
    "Phone Lock-Screen Alerts Active": "फ़ोन लॉक-स्क्रीन अलर्ट सक्रिय हैं",
    "Android Push Alerts Connected": "एंड्रॉइड पुश अलर्ट जुड़े हुए हैं",
    "App Notifications Enabled": "ऐप सूचनाएं चालू हैं",
    "Test Alert": "परीक्षण अलर्ट",
    "Retry": "पुनः प्रयास करें",
    "My Children": "मेरे बच्चे",

    // Gate Operations, Scanner, Logs, Directory & Admin
    "Gate Operations Center": "गेट संचालन केंद्र",
    "Today at Gate": "आज गेट पर",
    "Gate Activity Today": "आज की गेट गतिविधि",
    "Scan Gate QR Pass": "गेट QR पास स्कैन करें",
    "Record Van & Staff Entry / Exit": "वैन और कर्मचारी प्रवेश/निकास दर्ज करें",
    "Info Scanner": "सूचना स्कैनर",
    "Info QR Scanner": "सूचना QR स्कैनर",
    "Check van status": "वैन स्थिति जांचें",
    "Working Staff": "कार्यरत कर्मचारी",
    "Working Staffs": "कार्यरत कर्मचारी",
    "Gate operators": "गेट ऑपरेटर",
    "Daily Register": "दैनिक रजिस्टर",
    "Full audit logs": "पूरे ऑडिट लॉग",
    "Recent Gate Activity": "हालिया गेट गतिविधि",
    "Recent Activity Stream": "हालिया गतिविधि",
    "See All →": "सभी देखें →",
    "View Complete Register →": "पूरा रजिस्टर देखें →",
    "Pass Scanner": "पास स्कैनर",
    "Daily Log Register": "दैनिक लॉग रजिस्टर",
    "Driver Logs": "ड्राइवर लॉग",
    "Staff Logs": "कर्मचारी लॉग",
    "Campus Directory": "परिसर निर्देशिका",
    "Campus Directories": "परिसर संपर्क निर्देशिका",
    "Parents": "अभिभावक",
    "In Campus": "परिसर में",
    "Inside": "अंदर",
    "Entries": "प्रवेश",
    "Exits": "निकास",
    "Gate Entries": "गेट प्रवेश",
    "Gate Exits": "गेट निकास",
    "Total Entries": "कुल प्रवेश",
    "Total Exits": "कुल निकास",
    "Staff In Campus": "परिसर में कर्मचारी",
    "Vans In Campus": "परिसर में वैन",
    "No logs found for this date.": "इस तारीख के लिए कोई लॉग नहीं मिला।",
    "System Administrator Console": "सिस्टम एडमिनिस्ट्रेटर कंसोल",
    "Staff & Devices": "कर्मचारी व डिवाइस",
    "Gate": "गेट",
    "Trips": "यात्राएं",

    // Settings
    "Settings & Preferences": "सेटिंग्स और प्राथमिकताएं",
    "Configure language, visual theme, pickup location, and account profile.": "भाषा, थीम, पिकअप स्थान और खाता प्रोफ़ाइल बदलें।",
    "Language / भाषा": "भाषा / Language",
    "Profile & Security Settings": "प्रोफ़ाइल और सुरक्षा सेटिंग्स",
    "Staff Account Information": "कर्मचारी खाता जानकारी",
    "Managed by System Administrator": "सिस्टम एडमिनिस्ट्रेटर द्वारा नियंत्रित",
    "Staff account details, password, 4-digit PIN, and account deletion are controlled exclusively by the Administrator.": "कर्मचारी खाते का विवरण, कूटशब्द, पिन और खाता हटाना केवल एडमिन द्वारा नियंत्रित होता है।",
    "Display Name": "प्रदर्शित नाम",
    "Cannot be changed": "बदला नहीं जा सकता",
    "Change Password (Optional)": "कूटशब्द बदलें (वैकल्पिक)",
    "Save Profile Changes": "प्रोफ़ाइल परिवर्तन सहेजें",
    "Home Pickup Address & Location": "घर का पिकअप पता और स्थान",
    "Pickup Address": "पिकअप पता",
    "Re-Detect Live GPS Location": "लाइव GPS पुनः खोजें",
    "Save Location Changes": "स्थान परिवर्तन सहेजें",
    "Danger Zone — Delete Account": "खाता हटाएं (सावधान)",
    "Permanently Delete My Account": "मेरा खाता स्थायी रूप से हटाएं",
    "Download CampusRide App?": "क्या आप कैम्पसराइड ऐप डाउनलोड करना चाहते हैं?",
    "Want to download the CampusRide mobile app for faster access and instant alerts?": "तेज़ उपयोग और तुरंत अलर्ट के लिए क्या आप कैम्पसराइड मोबाइल ऐप डाउनलोड करना चाहते हैं?",
    "Yes, Download": "हाँ, डाउनलोड करें",
    "No, Stay Here": "नहीं, यहीं रहें",

    // Campus Directory, Print QRs, Driver & Live Map UI
    "Browse registered Parents, transport Drivers, and personally added Staff passes.": "पंजीकृत अभिभावक, परिवहन ड्राइवर और व्यक्तिगत रूप से जोड़े गए स्टाफ पास देखें।",
    "Parents": "अभिभावक",
    "👨‍👩‍👧 Parents": "👨‍👩‍👧 अभिभावक",
    "🚌 Drivers": "🚌 ड्राइवर",
    "👔 Staff": "👔 स्टाफ",
    "Registered Transport Drivers": "पंजीकृत परिवहन ड्राइवर",
    "🚌 Registered Transport Drivers": "🚌 पंजीकृत परिवहन ड्राइवर",
    "Drivers are automatically added with sequential Van names upon account creation.": "खाता बनने पर ड्राइवर क्रमिक वैन नामों के साथ अपने-आप जुड़ जाते हैं।",
    "Print All Driver QRs": "सभी ड्राइवर QR प्रिंट करें",
    "Print All Staff QRs": "सभी स्टाफ QR प्रिंट करें",
    "Print All Parent QRs": "सभी अभिभावक QR प्रिंट करें",
    "Search driver by name, phone number, or van plate...": "नाम, फ़ोन नंबर या वैन प्लेट से ड्राइवर खोजें...",
    "Search parent by name, phone, child, or van...": "नाम, फ़ोन, बच्चे या वैन से अभिभावक खोजें...",
    "Search staff by name, pass ID, or phone...": "नाम, पास आईडी या फ़ोन से स्टाफ खोजें...",
    "4-WHEELER VAN": "4-व्हीलर वैन",
    "🚌 4-WHEELER VAN": "🚌 4-व्हीलर वैन",
    "📞 Call": "📞 कॉल करें",
    "Call": "कॉल करें",
    "🎟️ Pass QR": "🎟️ पास QR",
    "Pass QR": "पास QR",
    "ℹ️ Info QR": "ℹ️ जानकारी QR",
    "Info QR": "जानकारी QR",
    "Joined Students in Van": "वैन में जुड़े छात्र",
    "👶 Joined Students in Van": "👶 वैन में जुड़े छात्र",
    "Search student name...": "छात्र का नाम खोजें...",
    "Start Morning Journey": "सुबह की यात्रा शुरू करें",
    "Start Afternoon Journey": "दोपहर की यात्रा शुरू करें",
    "Morning Journey Live": "सुबह की यात्रा लाइव है",
    "Afternoon Journey Live": "दोपहर की यात्रा लाइव है",
    "⏹ End Journey": "⏹ यात्रा समाप्त करें",
    "Morning Trip": "सुबह की ट्रिप",
    "Afternoon Trip": "दोपहर की ट्रिप",
    "Live Driver Fleet Map": "लाइव ड्राइवर फ़्लीट मैप",
    "Live Van Location Tracker": "लाइव वैन लोकेशन ट्रैकर",
    "Show Gate Pass QR": "गेट पास QR दिखाएं",
    // StaffHome, Scanner, Directory, Map, Van Requests
    "Scan driver and staff pass QRs with auto-alternation check.": "ऑटो-अल्टरनेशन जांच के साथ ड्राइवर और स्टाफ पास QR स्कैन करें।",
    "Scan driver info QR to verify if van arrived, left, or not yet entered.": "वैन आई, गई या अभी नहीं आई है, यह जांचने के लिए ड्राइवर जानकारी QR स्कैन करें।",
    "View real-time GPS location of every driver & transit van on the campus map.": "कैंपस मैप पर हर ड्राइवर और वैन की लाइव GPS लोकेशन देखें।",
    "Separated audit logs for Drivers & Staff (Entry/Exit and Journeys).": "ड्राइवर और स्टाफ के लिए अलग-अलग ऑडिट लॉग (प्रवेश/निकास और यात्रा)।",
    "Live GPS": "लाइव GPS",
    "LIVE GPS": "लाइव GPS",
    "TIME": "समय",
    "ENTITY": "प्रकार",
    "NAME": "नाम",
    "EVENT": "घटना",
    "GATE / OPERATOR": "गेट / ऑपरेटर",
    "ENTRY": "प्रवेश",
    "EXIT": "निकास",
    "Campus Staff Desk": "कैंपस स्टाफ डेस्क",
    "Switch Cam": "कैमरा बदलें",
    "Skip Alarm: ON": "स्किप अलार्म: चालू",
    "Skip Alarm: OFF": "स्किप अलार्म: बंद",
    "Pause": "रोकें",
    "Resume": "फिर शुरू करें",
    "Camera:": "कैमरा:",
    "Works at any tilt angle & glossy/reflective cards • Use ⚡ Auto for non-stop Entry & Exit": "किसी भी एंगल पर काम करता है • लगातार प्रवेश और निकास के लिए ⚡ ऑटो का उपयोग करें",
    "Manual Entry / Exit": "मैनुअल प्रवेश / निकास",
    "Mark Entry": "प्रवेश दर्ज करें",
    "Mark Exit": "निकास दर्ज करें",
    "Directions": "दिशा",
    "Call": "कॉल",
    "Address:": "पता:",
    "Not set yet": "अभी सेट नहीं किया गया",
    "Exact GPS Pin Saved": "सटीक GPS पिन सेव किया गया",
    "Recenter": "रीसेंटर करें",
    "🎯 Recenter": "🎯 रीसेंटर करें",
    "Fit All Vans": "सभी वैन देखें",
    "🌐 Fit All Vans": "🌐 सभी वैन देखें",
    "Streets": "सड़कें",
    "🗺️ Streets": "🗺️ सड़कें",
    "Satellite": "सैटेलाइट",
    "🛰️ Satellite": "🛰️ सैटेलाइट",
    "Bhavans School": "भवन्स स्कूल",
    "🏫 Bhavans School": "🏫 भवन्स स्कूल",
    "Van Requests": "वैन अनुरोध",
    "Requests": "अनुरोध",
    "Journey & Gate Alerts": "यात्रा और गेट अलर्ट",
    "Van Ride Requests Board": "वैन राइड अनुरोध बोर्ड",
    "Live status across all campus van drivers": "सभी कैंपस वैन ड्राइवरों की लाइव स्थिति",
    "Parent Van Requests": "अभिभावक वैन अनुरोध",
    "Approve to add student to your van, or decline": "अपनी वैन में छात्र जोड़ने के लिए स्वीकृत करें या अस्वीकार करें",
    "✓ Approve": "✓ स्वीकृत करें",
    "✕ Decline": "✕ अस्वीकार करें",
    "View Location": "लोकेशन देखें",
    "🗺️ View Location": "🗺️ लोकेशन देखें",
    "Not Decided Van? Send Request to All Drivers": "वैन तय नहीं की? सभी ड्राइवरों को अनुरोध भेजें",
    "Not decided van yet?": "अभी तक वैन तय नहीं की है?",
    "Navigate": "नेविगेट करें",
    "Download PC App": "PC ऐप डाउनलोड करें",
    "Browse registered Parents, transport Drivers, and personally added Staff passes.": "पंजीकृत अभिभावक, ट्रांसपोर्ट ड्राइवर और स्टाफ पास देखें।",
    "Parents self-registered via account registration with student pickup details.": "छात्र पिकअप विवरण के साथ स्वयं पंजीकृत अभिभावक।",
    "Drivers are automatically added with sequential Van names upon account creation.": "खाता बनने पर ड्राइवर अपने आप क्रमानुसार जुड़ जाते हैं।",
    "Assigned Van:": "आवंटित वैन:",
    "Unassigned": "आवंटित नहीं",
    "Child:": "बच्चा:",
    "Parent": "अभिभावक",
    "Gate Pass QR": "गेट पास QR",
    "Journey & Transit Alerts": "यात्रा और ट्रांज़िट अलर्ट",
    "Trip start, campus arrival & departure updates": "यात्रा शुरू, कैंपस आगमन और प्रस्थान अपडेट",
    "Student Transit Monitor": "छात्र ट्रांज़िट मॉनिटर",
    "No journey or transit alerts yet.": "अभी तक कोई यात्रा या ट्रांज़िट अलर्ट नहीं है।",
    "Absent Today": "आज अनुपस्थित",
    "🏖️ Absent Today": "🏖️ आज अनुपस्थित",
    "✓ Absent (Undo)": "✓ अनुपस्थित (हटाएं)",
    "✓ Absent Today (Undo)": "✓ आज अनुपस्थित (हटाएं)"
  }
};

const LOWER_DICTIONARY = {
  mr: Object.fromEntries(Object.entries(DICTIONARY.mr).map(([k, v]) => [k.toLowerCase(), v])),
  hi: Object.fromEntries(Object.entries(DICTIONARY.hi).map(([k, v]) => [k.toLowerCase(), v]))
};

const PATTERN_TRANSLATORS = {
  mr: [
    [/^All \((\d+)\)$/, (_, n) => `सर्व (${n})`],
    [/^Daily Logs \((\d+)\)$/, (_, n) => `दैनिक नोंदी (${n})`],
    [/^Students in (.+)$/, (_, v) => `${v} मधील विद्यार्थी`],
    [/^(\d+) Vans$/, (_, n) => `${n} व्हॅन`],
    [/^(\d+) Staff$/, (_, n) => `${n} कर्मचारी`],
    [/^(\d+) Students$/, (_, n) => `${n} विद्यार्थी`],
    [/^(\d+) events$/, (_, n) => `${n} नोंदी`],
    [/^Show (\d+) More Logs \((\d+) remaining\)$/, (_, a, b) => `आणखी ${a} नोंदी पहा (${b} बाकी)`],
    [/^Reached School — Drop All On Van \((\d+)\)$/, (_, n) => `शाळेत पोहोचला — व्हॅनमधील सर्व ड्रॉप करा (${n})`],
    [/^Pick Up All at School \((\d+)\)$/, (_, n) => `शाळेतून सर्व पिकअप करा (${n})`],
    [/^Drop All Remaining Home \((\d+)\)$/, (_, n) => `उर्वरित सर्व घरी ड्रॉप करा (${n})`],
    [/^(\d+) On Van • (\d+) At School$/, (_, a, b) => `${a} व्हॅनमध्ये • ${b} शाळेत`],
    [/^(\d+) On Van • (\d+) At Home$/, (_, a, b) => `${a} व्हॅनमध्ये • ${b} घरी`],
    [/^ON VAN \((Home|School)\)(.*)$/, (_, loc, rest) => `व्हॅनमध्ये (${loc === 'School' ? 'शाळा' : 'घर'})${rest}`],
    [/^DROPPED \((HOME|SCHOOL)\)(.*)$/, (_, loc, rest) => `ड्रॉप (${loc === 'SCHOOL' ? 'शाळा' : 'घर'})${rest}`],
    [/^Choose Driver \/ Van \((\d+) Available\)$/, (_, n) => `चालक / व्हॅन निवडा (${n} उपलब्ध)`],
    [/^Plate:\s*(.+)$/, (_, p) => `नंबर प्लेट: ${p}`],
    [/^Van (\d+)$/, (_, n) => `व्हॅन ${n}`],
    [/^Staff (\d+)$/, (_, n) => `कर्मचारी ${n}`],
    [/^Call Parent \((.+)\)$/, (_, ph) => `पालकांना कॉल करा (${ph})`]
  ],
  hi: [
    [/^All \((\d+)\)$/, (_, n) => `सभी (${n})`],
    [/^Daily Logs \((\d+)\)$/, (_, n) => `दैनिक लॉग (${n})`],
    [/^Students in (.+)$/, (_, v) => `${v} के छात्र`],
    [/^(\d+) Vans$/, (_, n) => `${n} वैन`],
    [/^(\d+) Staff$/, (_, n) => `${n} कर्मचारी`],
    [/^(\d+) Students$/, (_, n) => `${n} छात्र`],
    [/^(\d+) events$/, (_, n) => `${n} अपडेट`],
    [/^Show (\d+) More Logs \((\d+) remaining\)$/, (_, a, b) => `${a} और लॉग दिखाएं (${b} शेष)`],
    [/^Reached School — Drop All On Van \((\d+)\)$/, (_, n) => `स्कूल पहुँचे — वैन के सभी छात्र ड्रॉप करें (${n})`],
    [/^Pick Up All at School \((\d+)\)$/, (_, n) => `स्कूल से सभी को पिकअप करें (${n})`],
    [/^Drop All Remaining Home \((\d+)\)$/, (_, n) => `शेष सभी को घर ड्रॉप करें (${n})`],
    [/^(\d+) On Van • (\d+) At School$/, (_, a, b) => `${a} वैन में • ${b} स्कूल में`],
    [/^(\d+) On Van • (\d+) At Home$/, (_, a, b) => `${a} वैन में • ${b} घर पर`],
    [/^ON VAN \((Home|School)\)(.*)$/, (_, loc, rest) => `वैन में (${loc === 'School' ? 'स्कूल' : 'घर'})${rest}`],
    [/^DROPPED \((HOME|SCHOOL)\)(.*)$/, (_, loc, rest) => `ड्रॉप (${loc === 'SCHOOL' ? 'स्कूल' : 'घर'})${rest}`],
    [/^Choose Driver \/ Van \((\d+) Available\)$/, (_, n) => `ड्राइवर / वैन चुनें (${n} उपलब्ध)`],
    [/^Plate:\s*(.+)$/, (_, p) => `नंबर प्लेट: ${p}`],
    [/^Van (\d+)$/, (_, n) => `वैन ${n}`],
    [/^Staff (\d+)$/, (_, n) => `स्टाफ ${n}`],
    [/^Call Parent \((.+)\)$/, (_, ph) => `अभिभावक को कॉल करें (${ph})`]
  ]
};

class I18nSystem {
  constructor() {
    this.currentLang = localStorage.getItem('campusride_lang') || 'en';
    this.nodeOriginals = new WeakMap();
    this.isTranslating = false;
    this.observerStarted = false;
    this.rafPending = false;
  }

  get lang() {
    return this.currentLang;
  }

  setLanguage(lang) {
    if (['en', 'mr', 'hi'].includes(lang)) {
      this.currentLang = lang;
      localStorage.setItem('campusride_lang', lang);
      window.dispatchEvent(new CustomEvent('campusride_lang_change', { detail: lang }));
      this.translateDOM();
    }
  }

  t(str) {
    if (!str || typeof str !== 'string') return str;
    if (this.currentLang === 'en') return str;
    const trimmed = str.trim();
    const dict = DICTIONARY[this.currentLang];
    const lowerDict = LOWER_DICTIONARY[this.currentLang];
    if (dict && dict[trimmed]) return dict[trimmed];
    if (lowerDict && lowerDict[trimmed.toLowerCase()]) return lowerDict[trimmed.toLowerCase()];

    const patterns = PATTERN_TRANSLATORS[this.currentLang] || [];
    for (const [regex, fn] of patterns) {
      const m = trimmed.match(regex);
      if (m) return fn(...m);
    }

    // Transliterate remaining English names/labels (e.g., driver/staff/parent names) into Devanagari
    if ((this.currentLang === 'mr' || this.currentLang === 'hi') && /[A-Za-z]{2,}/.test(trimmed)) {
      return this.transliterateToDevanagari(trimmed);
    }
    return str;
  }

  transliterateWord(word) {
    if (!word || !/[A-Za-z]/.test(word)) return word;
    // Preserve short acronyms/codes/plates (e.g., QR, GPS, MH, DC, AM, PM, ON, OFF, SOS, USB, PC, ID)
    if (/^[A-Z0-9]{1,4}$/.test(word) || /^(https?:|www\.|#|\/)/i.test(word) || /@/.test(word)) return word;

    const w = word.toLowerCase();
    const digraphs = {
      'ksh': 'क्ष', 'gya': 'ज्ञ', 'shh': 'ष',
      'chh': 'छ', 'bh': 'भ', 'ch': 'च', 'dh': 'ध', 'gh': 'घ', 'jh': 'झ',
      'kh': 'ख', 'ph': 'फ', 'sh': 'श', 'th': 'थ', 'ng': 'ंग', 'nk': 'ंक',
      'ee': 'ी', 'oo': 'ू', 'aa': 'ा', 'ai': 'ै', 'au': 'ौ', 'ou': 'ौ', 'ri': 'ृ'
    };
    const cons = {
      'b': 'ब', 'c': 'क', 'd': 'द', 'f': 'फ', 'g': 'ग', 'h': 'ह', 'j': 'ज',
      'k': 'क', 'l': 'ल', 'm': 'म', 'n': 'न', 'p': 'प', 'q': 'क', 'r': 'र',
      's': 'स', 't': 'त', 'v': 'व', 'w': 'व', 'x': 'क्स', 'y': 'य', 'z': 'ज़'
    };
    const initVowels = { 'a': 'अ', 'e': 'ए', 'i': 'इ', 'o': 'ओ', 'u': 'उ' };
    const matras = { 'a': 'ा', 'e': 'े', 'i': 'ि', 'o': 'ो', 'u': 'ु' };

    let out = '';
    let i = 0;
    let lastWasCons = false;

    while (i < w.length) {
      let matched = false;
      for (const len of [3, 2]) {
        const sub = w.slice(i, i + len);
        if (digraphs[sub]) {
          const val = digraphs[sub];
          if (['ी', 'ू', 'ा', 'ै', 'ौ', 'ृ'].includes(val)) {
            out += lastWasCons ? val : ({ 'ी': 'ई', 'ू': 'ऊ', 'ा': 'आ', 'ै': 'ऐ', 'ौ': 'औ', 'ृ': 'ऋ' }[val] || val);
            lastWasCons = false;
          } else {
            if (lastWasCons) out += '्';
            out += val;
            lastWasCons = true;
          }
          i += len;
          matched = true;
          break;
        }
      }
      if (matched) continue;

      const ch = w[i];
      if (initVowels[ch]) {
        if (lastWasCons) {
          if (ch === 'a') {
            // inherent schwa after consonant (add ा only if word ends in a and >2 chars like Priya)
            if (i === w.length - 1 && w.length > 2) out += 'ा';
          } else {
            out += matras[ch];
          }
        } else {
          out += initVowels[ch];
        }
        lastWasCons = false;
      } else if (cons[ch]) {
        if (lastWasCons && i > 0) {
          // Avoid double halant spam at end; only join clear conjuncts
          if (i < w.length - 1) out += '्';
        }
        out += cons[ch];
        lastWasCons = true;
      } else {
        out += word[i];
        lastWasCons = false;
      }
      i++;
    }
    return out;
  }

  transliterateToDevanagari(text) {
    if (!text || typeof text !== 'string') return text;
    // Skip pure time/date/plate strings
    if (/^\d{1,2}:\d{2}(:\d{2})?\s*(AM|PM)?$/i.test(text.trim())) return text;
    if (/^[A-Z]{2}\s*\d{1,2}\s*[A-Z]{1,3}\s*\d{1,4}$/i.test(text.trim())) return text;
    return text.replace(/[A-Za-z][A-Za-z0-9'.-]*/g, (tok) => {
      const lower = tok.toLowerCase();
      const dict = DICTIONARY[this.currentLang];
      const lowerDict = LOWER_DICTIONARY[this.currentLang];
      if (dict && dict[tok]) return dict[tok];
      if (lowerDict && lowerDict[lower]) return lowerDict[lower];
      return this.transliterateWord(tok);
    });
  }

  startObserver() {
    if (this.observerStarted || typeof MutationObserver === 'undefined') return;
    this.observerStarted = true;
    const obs = new MutationObserver(() => {
      if (this.isTranslating || this.currentLang === 'en' || this.rafPending) return;
      this.rafPending = true;
      requestAnimationFrame(() => {
        this.rafPending = false;
        if (!this.isTranslating && this.currentLang !== 'en') {
          this.translateDOM();
        }
      });
    });
    if (document.body) {
      obs.observe(document.body, { childList: true, subtree: true });
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        if (document.body) obs.observe(document.body, { childList: true, subtree: true });
      });
    }
  }

  translateDOM(root = (typeof document !== 'undefined' ? document.body : null)) {
    if (!root) return;
    this.startObserver();
    this.isTranslating = true;
    try {
      const lang = this.currentLang;
      const walker = document.createTreeWalker(
        root,
        NodeFilter.SHOW_TEXT,
        {
          acceptNode: (node) => {
            if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_SKIP;
            const parent = node.parentElement;
            if (!parent) return NodeFilter.FILTER_SKIP;
            const tag = parent.tagName.toLowerCase();
            if (tag === 'script' || tag === 'style' || tag === 'textarea' || parent.isContentEditable) {
              return NodeFilter.FILTER_SKIP;
            }
            if (parent.closest('[data-no-translit="1"]')) return NodeFilter.FILTER_SKIP;
            return NodeFilter.FILTER_ACCEPT;
          }
        }
      );

      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);

      for (const node of nodes) {
        if (!this.nodeOriginals.has(node)) {
          this.nodeOriginals.set(node, node.nodeValue);
        }
        const origRaw = this.nodeOriginals.get(node);
        if (lang === 'en') {
          if (node.nodeValue !== origRaw) node.nodeValue = origRaw;
          continue;
        }
        const origTrimmed = origRaw.trim();
        const translated = this.t(origTrimmed);
        if (translated && translated !== origTrimmed) {
          const nextVal = origRaw.replace(origTrimmed, translated);
          if (node.nodeValue !== nextVal) node.nodeValue = nextVal;
        } else if (node.nodeValue !== origRaw) {
          node.nodeValue = origRaw;
        }
      }

      root.querySelectorAll('input[placeholder], textarea[placeholder], [title]').forEach(el => {
        if (el.closest('[data-no-translit="1"]')) return;

        if (el.hasAttribute('placeholder')) {
          if (el.dataset.i18nOrigPh === undefined) {
            el.dataset.i18nOrigPh = el.getAttribute('placeholder') || '';
          }
          const origPh = el.dataset.i18nOrigPh;
          if (lang === 'en') {
            if (el.getAttribute('placeholder') !== origPh) el.setAttribute('placeholder', origPh);
          } else {
            const trPh = this.t(origPh);
            if (el.getAttribute('placeholder') !== trPh) el.setAttribute('placeholder', trPh);
          }
        }

        if (el.hasAttribute('title')) {
          if (el.dataset.i18nOrigTitle === undefined) {
            el.dataset.i18nOrigTitle = el.getAttribute('title') || '';
          }
          const origTitle = el.dataset.i18nOrigTitle;
          if (lang === 'en') {
            if (el.getAttribute('title') !== origTitle) el.setAttribute('title', origTitle);
          } else {
            const trTitle = this.t(origTitle);
            if (el.getAttribute('title') !== trTitle) el.setAttribute('title', trTitle);
          }
        }
      });
    } finally {
      this.isTranslating = false;
    }
  }
}

window.i18n = new I18nSystem();
window.t = (str) => window.i18n.t(str);

window.goBack = function() {
  const hash = window.location.hash || '';
  if (hash.startsWith('#/register') || hash.startsWith('#/forgot')) {
    window.location.hash = '#/login';
  } else if (hash === '#/' || hash === '' || hash === '#') {
    // Already on home
  } else {
    window.location.hash = '#/';
  }
};
