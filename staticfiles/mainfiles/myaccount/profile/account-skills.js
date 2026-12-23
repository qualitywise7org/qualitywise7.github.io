// ============================================================
// Skills list for My Account: suggestions while typing, and the names the CV
// reader looks for. Each entry is a display name plus other spellings.
// strict: the name is also a common word or a single letter (C, R, Go ...),
// so it only counts when it appears in a CV's skills section or a project's
// tech list, never in free text.
//
// Pure data + a small matcher. No DOM, no network.
// Plus about 1,700 more skills from every field (health, trades, accounts,
// hospitality ...), generated from the work-profiles CSV into
// account-skills-extra.js by work-profiles/tools/build-cv-skills.mjs.
// ============================================================
import { EXTRA_SKILLS } from "/staticfiles/mainfiles/myaccount/profile/account-skills-extra.js";

export const SKILLS = [
  // programming languages
  ["JavaScript", ["javascript", "js", "es6", "ecmascript"]],
  ["TypeScript", ["typescript", "ts"]],
  ["Python", ["python", "python3"]],
  ["Java", ["java", "core java", "java se", "java ee", "j2ee"]],
  ["C", ["c", "c language", "c programming"], true],
  ["C++", ["c++", "cpp", "c plus plus"]],
  ["C#", ["c#", "c sharp", "csharp"]],
  ["Go", ["go", "golang"], true],
  ["Rust", ["rust"]],
  ["Kotlin", ["kotlin"]],
  ["Swift", ["swift"]],
  ["Dart", ["dart"]],
  ["PHP", ["php"]],
  ["Ruby", ["ruby"]],
  ["R", ["r", "r programming", "r language"], true],
  ["MATLAB", ["matlab"]],
  ["Scala", ["scala"]],
  ["Perl", ["perl"]],
  ["Bash", ["bash", "shell scripting", "shell script", "unix shell"]],
  ["PowerShell", ["powershell"]],
  ["SQL", ["sql", "pl/sql", "plsql", "t-sql"]],
  ["Embedded C", ["embedded c"]],
  ["Verilog", ["verilog"]],
  ["VHDL", ["vhdl"]],
  ["Assembly", ["assembly language", "assembly"], true],
  // web
  ["HTML", ["html", "html5"]],
  ["CSS", ["css", "css3"]],
  ["Sass", ["sass", "scss"]],
  ["Bootstrap", ["bootstrap"]],
  ["Tailwind CSS", ["tailwind", "tailwind css", "tailwindcss"]],
  ["jQuery", ["jquery"]],
  ["React", ["react", "react.js", "reactjs", "react js"]],
  ["React Native", ["react native"]],
  ["Next.js", ["next.js", "nextjs", "next js"]],
  ["Angular", ["angular", "angularjs", "angular.js"]],
  ["Vue.js", ["vue", "vue.js", "vuejs"]],
  ["Svelte", ["svelte"]],
  ["Redux", ["redux"]],
  ["Node.js", ["node", "node.js", "nodejs", "node js"]],
  ["Express.js", ["express", "express.js", "expressjs"]],
  ["Django", ["django"]],
  ["Flask", ["flask"]],
  ["FastAPI", ["fastapi"]],
  ["Spring Boot", ["spring boot", "springboot"]],
  ["Spring", ["spring framework", "spring mvc"]],
  ["Hibernate", ["hibernate"]],
  [".NET", [".net", "dotnet", "asp.net", ".net core"]],
  ["Laravel", ["laravel"]],
  ["Ruby on Rails", ["ruby on rails", "rails"]],
  ["WordPress", ["wordpress"]],
  ["Shopify", ["shopify"]],
  ["REST APIs", ["rest", "rest api", "rest apis", "restful", "restful apis", "restful api"]],
  ["GraphQL", ["graphql"]],
  ["Webpack", ["webpack"]],
  ["Vite", ["vite"]],
  ["Three.js", ["three.js", "threejs"]],
  // mobile
  ["Android", ["android", "android development"]],
  ["iOS", ["ios", "ios development"]],
  ["Flutter", ["flutter"]],
  // data and AI
  ["Machine Learning", ["machine learning", "ml"]],
  ["Deep Learning", ["deep learning", "dl"]],
  ["Artificial Intelligence", ["artificial intelligence", "ai"]],
  ["Generative AI", ["generative ai", "genai", "gen ai"]],
  ["LLMs", ["llm", "llms", "large language models"]],
  ["Prompt Engineering", ["prompt engineering"]],
  ["NLP", ["nlp", "natural language processing"]],
  ["Computer Vision", ["computer vision"]],
  ["OpenCV", ["opencv"]],
  ["Data Analysis", ["data analysis", "data analytics"]],
  ["Data Science", ["data science"]],
  ["Data Visualization", ["data visualization", "data visualisation"]],
  ["Statistics", ["statistics"]],
  ["Pandas", ["pandas"]],
  ["NumPy", ["numpy"]],
  ["Matplotlib", ["matplotlib"]],
  ["Seaborn", ["seaborn"]],
  ["Scikit-learn", ["scikit-learn", "sklearn", "scikit learn"]],
  ["TensorFlow", ["tensorflow"]],
  ["Keras", ["keras"]],
  ["PyTorch", ["pytorch"]],
  ["Hugging Face", ["hugging face", "huggingface", "transformers"]],
  ["LangChain", ["langchain"]],
  ["Power BI", ["power bi", "powerbi"]],
  ["Tableau", ["tableau"]],
  ["Looker", ["looker"]],
  ["Excel", ["excel", "ms excel", "microsoft excel", "advanced excel"]],
  ["Google Sheets", ["google sheets"]],
  ["Hadoop", ["hadoop"]],
  ["Apache Spark", ["spark", "apache spark", "pyspark"]],
  ["Kafka", ["kafka", "apache kafka"]],
  ["Airflow", ["airflow", "apache airflow"]],
  ["Snowflake", ["snowflake"]],
  ["ETL", ["etl"]],
  // databases
  ["MySQL", ["mysql"]],
  ["PostgreSQL", ["postgresql", "postgres"]],
  ["MongoDB", ["mongodb", "mongo db", "mongo"]],
  ["SQLite", ["sqlite"]],
  ["Oracle", ["oracle", "oracle db"]],
  ["SQL Server", ["sql server", "mssql", "ms sql"]],
  ["Redis", ["redis"]],
  ["Firebase", ["firebase", "firestore"]],
  ["Supabase", ["supabase"]],
  ["Elasticsearch", ["elasticsearch", "elastic search"]],
  ["DBMS", ["dbms", "database management"]],
  // cloud, devops, tools
  ["AWS", ["aws", "amazon web services"]],
  ["Microsoft Azure", ["azure", "microsoft azure"]],
  ["Google Cloud", ["gcp", "google cloud", "google cloud platform"]],
  ["Docker", ["docker"]],
  ["Kubernetes", ["kubernetes", "k8s"]],
  ["Jenkins", ["jenkins"]],
  ["CI/CD", ["ci/cd", "ci cd", "continuous integration"]],
  ["Terraform", ["terraform"]],
  ["Ansible", ["ansible"]],
  ["Linux", ["linux", "ubuntu", "unix"]],
  ["Git", ["git"]],
  ["GitHub", ["github"]],
  ["GitLab", ["gitlab"]],
  ["Postman", ["postman"]],
  ["Jira", ["jira"]],
  ["VS Code", ["vs code", "vscode", "visual studio code"]],
  ["Selenium", ["selenium"]],
  ["JUnit", ["junit"]],
  ["Cypress", ["cypress"]],
  ["Jest", ["jest"]],
  ["Manual Testing", ["manual testing"]],
  ["Agile", ["agile"]],
  ["Scrum", ["scrum"]],
  // computer science basics
  ["Data Structures", ["data structures", "data structure"]],
  ["Algorithms", ["algorithms", "algorithm design"]],
  ["DSA", ["dsa", "data structures and algorithms"]],
  ["OOP", ["oop", "oops", "object oriented programming", "object-oriented programming"]],
  ["Operating Systems", ["operating systems", "operating system"]],
  ["Computer Networks", ["computer networks", "computer networking"]],
  ["System Design", ["system design"]],
  ["Networking", ["networking", "ccna"]],
  ["Cybersecurity", ["cybersecurity", "cyber security", "information security"]],
  ["Ethical Hacking", ["ethical hacking", "penetration testing"]],
  ["Blockchain", ["blockchain", "solidity", "web3"]],
  ["Microservices", ["microservices"]],
  // hardware and engineering
  ["Arduino", ["arduino"]],
  ["Raspberry Pi", ["raspberry pi"]],
  ["IoT", ["iot", "internet of things"]],
  ["PCB Design", ["pcb design", "pcb"]],
  ["AutoCAD", ["autocad", "auto cad"]],
  ["SolidWorks", ["solidworks", "solid works"]],
  ["CATIA", ["catia"]],
  ["ANSYS", ["ansys"]],
  ["Revit", ["revit"]],
  ["STAAD Pro", ["staad pro", "staad.pro", "staad"]],
  ["PLC", ["plc", "plc programming"]],
  // design and media
  ["Figma", ["figma"]],
  ["Adobe XD", ["adobe xd"]],
  ["UI/UX Design", ["ui/ux", "ui ux", "ux design", "ui design", "user experience", "ux"]],
  ["Graphic Design", ["graphic design", "graphic designing"]],
  ["Photoshop", ["photoshop", "adobe photoshop"]],
  ["Illustrator", ["illustrator", "adobe illustrator"]],
  ["InDesign", ["indesign", "adobe indesign"]],
  ["Canva", ["canva"]],
  ["Premiere Pro", ["premiere pro", "adobe premiere", "adobe premiere pro"]],
  ["After Effects", ["after effects", "adobe after effects"]],
  ["Video Editing", ["video editing"]],
  ["Blender", ["blender"]],
  ["Unity", ["unity", "unity3d"], true],
  ["Unreal Engine", ["unreal engine", "unreal"]],
  ["Photography", ["photography"]],
  // business, office, marketing
  ["MS Office", ["ms office", "microsoft office", "ms-office"]],
  ["MS Word", ["ms word", "microsoft word"]],
  ["PowerPoint", ["powerpoint", "ms powerpoint", "microsoft powerpoint"]],
  ["Tally", ["tally", "tally erp", "tally erp 9", "tally erp9", "tally prime"]],
  ["Accounting", ["accounting", "accountancy"]],
  ["GST", ["gst"]],
  ["Taxation", ["taxation", "income tax"]],
  ["Financial Analysis", ["financial analysis"]],
  ["Financial Modelling", ["financial modelling", "financial modeling"]],
  ["SAP", ["sap", "sap erp"]],
  ["Salesforce", ["salesforce"]],
  ["CRM", ["crm"]],
  ["Digital Marketing", ["digital marketing"]],
  ["SEO", ["seo", "search engine optimization", "search engine optimisation"]],
  ["Social Media Marketing", ["social media marketing", "smm"]],
  ["Google Analytics", ["google analytics"]],
  ["Google Ads", ["google ads", "adwords"]],
  ["Content Writing", ["content writing", "content creation"]],
  ["Copywriting", ["copywriting"]],
  ["Sales", ["sales"], true],
  ["Marketing", ["marketing"], true],
  ["Business Development", ["business development"]],
  ["Customer Service", ["customer service", "customer support"]],
  ["Project Management", ["project management"]],
  ["Product Management", ["product management"]],
  ["Recruitment", ["recruitment", "talent acquisition"]],
  // people skills (only from a skills section: they are common words)
  ["Communication", ["communication", "communication skills"], true],
  ["Leadership", ["leadership"], true],
  ["Teamwork", ["teamwork", "team work", "team player"], true],
  ["Problem Solving", ["problem solving", "problem-solving"], true],
  ["Critical Thinking", ["critical thinking"], true],
  ["Time Management", ["time management"], true],
  ["Public Speaking", ["public speaking"], true],
  ["Negotiation", ["negotiation"], true],
  ["Adaptability", ["adaptability"], true],
  ["Creativity", ["creativity"], true],
];

const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();

// alias -> display name
const BY_ALIAS = new Map();
const STRICT = new Set();
for (const [name, aliases, strict] of SKILLS) {
  for (const a of [name, ...aliases]) BY_ALIAS.set(norm(a), name);
  if (strict) STRICT.add(name);
}

// The longer list from the work profiles (every field, not only IT). The main
// list above wins: an extra skill whose name or spelling it already has is
// skipped, and so is a spelling another skill already uses.
export const ALL_SKILLS = SKILLS.slice();
for (const [name, aliases, strict] of EXTRA_SKILLS) {
  if (BY_ALIAS.has(norm(name))) continue;
  const own = aliases.filter((a) => !BY_ALIAS.has(norm(a)));
  for (const a of [name, ...own]) BY_ALIAS.set(norm(a), name);
  if (strict) STRICT.add(name);
  ALL_SKILLS.push([name, own, strict]);
}

export const SKILL_NAMES = ALL_SKILLS.map(([name]) => name);

// The display name for a typed skill, or null when it is not in the list.
export function canonicalSkill(text) {
  return BY_ALIAS.get(norm(text)) || null;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Free-text matcher for the non-strict names. Boundaries are "not a letter,
// digit, + or #" so "Java" doesn't match "JavaScript" and "C++" stays whole.
const FREE = [];
for (const [name, aliases] of ALL_SKILLS) {
  if (STRICT.has(name)) continue;
  const parts = [name, ...aliases].map(norm).filter((a) => a.length >= 2 && !["ai", "ml", "dl", "ts", "js", "ux", "pcb", "plc", "crm", "etl", "rest", "go"].includes(a));
  if (!parts.length) continue;
  FREE.push([name, new RegExp(`(?<![a-z0-9+#.])(?:${parts.map(escapeRe).join("|")})(?![a-z0-9+#])`, "i")]);
}

// Known skills mentioned anywhere in a piece of text (strict ones excluded).
export function skillsInText(text) {
  const t = " " + String(text || "").toLowerCase() + " ";
  const out = [];
  for (const [name, re] of FREE) if (re.test(t)) out.push(name);
  return out;
}

// Suggestions for the skills input: names starting with the typed text
// first, then names containing it.
export function suggestSkills(typed, exclude = [], limit = 8) {
  const q = norm(typed);
  if (!q) return [];
  const skip = new Set(exclude.map(norm));
  const starts = [];
  const contains = [];
  for (const name of SKILL_NAMES) {
    const n = norm(name);
    if (skip.has(n)) continue;
    if (n.startsWith(q)) starts.push(name);
    else if (n.includes(q)) contains.push(name);
  }
  return [...starts, ...contains].slice(0, limit);
}
