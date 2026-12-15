
// إعدادات مشروع Family Hub
const SUPABASE_URL = "https://ajxjofbohbgxpzcelrwz.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_z3ebqAMztFP_y0IR_TmFyA_yQ7NuTx-";

let db = null;
let currentRole = null;
let editingMemberId = null;

let selectedPhotoFile = null;
let currentPhotoPath = null;
let removePhotoRequested = false;

const PHOTO_BUCKET = "Family-Photo";

const $ = (id) => document.getElementById(id);
const show = (id) => $(id).classList.remove("hidden");
const hide = (id) => $(id).classList.add("hidden");

const message = (id, text, error = false) => {
  $(id).textContent = text;
  $(id).style.color = error ? "#b34b4b" : "#16815e";
};

function init() {
  if (!window.supabase) {
    $("connectionLabel").textContent = "تعذر تحميل مكتبة الاتصال";
    message("loginMessage", "تحقق من اتصال الإنترنت ثم أعد تحميل الصفحة.", true);
    return;
  }

  db = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
  );

  $("connectionLabel").textContent = "جاهز للاتصال";

  $("loginForm").addEventListener("submit", login);
  $("logoutBtn").addEventListener("click", logout);
  $("addMemberBtn").addEventListener("click", () => openMemberForm());
  $("cancelFormBtn").addEventListener("click", closeMemberForm);
  $("memberForm").addEventListener("submit", saveMember);

  $("memberPhoto").addEventListener("change", previewPhoto);
  $("removePhotoBtn").addEventListener("click", removeSelectedPhoto);

  db.auth.getSession().then(({ data }) => {
    if (data.session) enterDashboard();
  });

  db.auth.onAuthStateChange((_event, session) => {
    if (!session) showLogin();
  });
}

async function login(event) {
  event.preventDefault();
  message("loginMessage", "جاري تسجيل الدخول...");

  const { error } = await db.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });

  if (error) return message("loginMessage", error.message, true);

  await enterDashboard();
}

async function logout() {
  await db.auth.signOut();
  showLogin();
}

function showLogin() {
  show("loginView");
  hide("dashboardView");
  hide("logoutBtn");
}

async function enterDashboard() {
  const { data: { user } } = await db.auth.getUser();

  if (!user) return showLogin();

  const { data: roleRow, error } = await db
    .from("family_user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error || !roleRow) {
    await db.auth.signOut();
    showLogin();

    return message(
      "loginMessage",
      "الحساب لم تتم إضافته للعائلة بعد. تواصل مع المدير.",
      true
    );
  }

  currentRole = roleRow.role;

  hide("loginView");
  show("dashboardView");
  show("logoutBtn");

  $("roleBadge").textContent =
    currentRole === "admin" ? "مدير العائلة" : "مشاهد";

  $("roleText").textContent =
    currentRole === "admin" ? "مدير" : "مشاهد";

  if (currentRole === "admin") show("addMemberBtn");
  else hide("addMemberBtn");

  closeMemberForm();
  await loadMembers();
}

async function getPhotoUrl(path) {
  if (!path) return null;

  const { data, error } = await db.storage
    .from(PHOTO_BUCKET)
    .createSignedUrl(path, 3600);

  if (error) {
    console.error("Photo URL error:", error);
    return null;
  }

  return data.signedUrl;
}

async function loadMembers() {
  const grid = $("membersGrid");

  grid.innerHTML =
    '<div class="empty-state">جاري تحميل البيانات...</div>';

  const { data, error } = await db
    .from("family_members")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    grid.innerHTML =
      '<div class="empty-state">تعذر تحميل البيانات. راجع إعدادات الصلاحيات.</div>';
    return;
  }

  $("memberCount").textContent = data.length;

  if (!data.length) {
    grid.innerHTML =
      '<div class="empty-state">لسه مفيش أفراد مضافين.</div>';
    return;
  }

  const members = await Promise.all(
    data.map(async member => ({
      ...member,
      photoSignedUrl: await getPhotoUrl(member.photo_url)
    }))
  );

  grid.innerHTML = members.map(member => {
    const age = member.date_of_birth
      ? calculateAge(member.date_of_birth) + " سنة"
      : "غير محدد";

    const avatar = member.photoSignedUrl
      ? `<img class="member-photo" src="${escapeHtml(member.photoSignedUrl)}" alt="صورة ${escapeHtml(member.full_name)}">`
      : `<div class="avatar">${escapeHtml(member.full_name.trim().charAt(0) || "؟")}</div>`;

    const actions = currentRole === "admin" ? `
      <div class="card-actions">
        <button class="btn btn-ghost" data-edit="${escapeHtml(member.id)}">تعديل</button>
        <button class="btn btn-ghost" data-delete="${escapeHtml(member.id)}">حذف</button>
      </div>` : "";

    return `
      <article class="member-card">
        <div class="member-head">
          ${avatar}
          <div>
            <h3>${escapeHtml(member.full_name)}</h3>
            <small>العمر: ${age}</small>
          </div>
        </div>

        <div class="member-details">
          <div>الطول<b>${member.height ?? "—"} ${member.height ? "سم" : ""}</b></div>
          <div>الوزن<b>${member.weight ?? "—"} ${member.weight ? "كجم" : ""}</b></div>
          <div>المرحلة الدراسية<b>${escapeHtml(member.school_year || "—")}</b></div>
          <div>تاريخ الميلاد<b>${escapeHtml(member.date_of_birth || "—")}</b></div>
          <div>فصيلة الدم<b>${escapeHtml(member.blood_type || "—")}</b></div>
          <div>الهواية المفضلة<b>${escapeHtml(member.hobby || "—")}</b></div>
          <div>الأكلة المفضلة<b>${escapeHtml(member.favorite_food || "—")}</b></div>
        </div>

        ${member.notes
          ? `<div class="member-notes">${escapeHtml(member.notes)}</div>`
          : ""}

        ${actions}
      </article>
       `;
  }).join("");

  grid.querySelectorAll(".member-photo").forEach(photo => {
  photo.addEventListener("click", () => {
    const overlay = document.createElement("div");
    overlay.className = "photo-lightbox";

    const largeImage = document.createElement("img");
    largeImage.src = photo.src;
    largeImage.alt = photo.alt;

    overlay.appendChild(largeImage);

    overlay.addEventListener("click", () => {
      overlay.remove();
    });

    document.body.appendChild(overlay);
  });
});
  grid.querySelectorAll("[data-edit]").forEach(btn => {
    btn.addEventListener("click", () => {
      const member = members.find(x => x.id === btn.dataset.edit);
      openMemberForm(member);
    });
  });

  grid.querySelectorAll("[data-delete]").forEach(btn => {
    btn.addEventListener("click", () => deleteMember(btn.dataset.delete));
  });
}

function calculateAge(date) {
  const born = new Date(date + "T00:00:00");
  const now = new Date();

  let age = now.getFullYear() - born.getFullYear();

  const beforeBirthday =
    now.getMonth() < born.getMonth() ||
    (now.getMonth() === born.getMonth() &&
      now.getDate() < born.getDate());

  if (beforeBirthday) age--;

  return age;
}

function resetPhotoControls() {
  selectedPhotoFile = null;
  currentPhotoPath = null;
  removePhotoRequested = false;

  $("memberPhoto").value = "";
  $("photoPreview").src = "";

  hide("photoPreview");
  hide("removePhotoBtn");
}

function previewPhoto(event) {
  const file = event.target.files[0];

  if (!file) return;

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp"
  ];

  if (!allowedTypes.includes(file.type)) {
    message("formMessage", "اختار صورة JPG أو PNG أو WEBP فقط.", true);
    $("memberPhoto").value = "";
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    message("formMessage", "حجم الصورة لازم يكون 5 ميجابايت أو أقل.", true);
    $("memberPhoto").value = "";
    return;
  }

  selectedPhotoFile = file;
  removePhotoRequested = false;

  $("photoPreview").src = URL.createObjectURL(file);

  show("photoPreview");
  show("removePhotoBtn");

  message("formMessage", "تم اختيار الصورة. اضغط حفظ البيانات لحفظها.");
}

function removeSelectedPhoto() {
  selectedPhotoFile = null;
  removePhotoRequested = true;

  $("memberPhoto").value = "";
  $("photoPreview").src = "";

  hide("photoPreview");
  hide("removePhotoBtn");

  message("formMessage", "تم تحديد إزالة الصورة. احفظ التعديلات لتأكيدها.");
}

async function openMemberForm(member = null) {
  if (currentRole !== "admin") return;

  editingMemberId = member?.id || null;

  resetPhotoControls();

  $("memberFormTitle").textContent =
    member ? "تعديل بيانات فرد" : "إضافة فرد جديد";

  $("memberId").value = member?.id || "";
  $("fullName").value = member?.full_name || "";
  $("birthDate").value = member?.date_of_birth || "";
  $("height").value = member?.height ?? "";
  $("weight").value = member?.weight ?? "";
  $("schoolYear").value = member?.school_year || "";
  $("notes").value = member?.notes || "";

  $("bloodType").value = member?.blood_type || "";
  $("hobby").value = member?.hobby || "";
  $("favoriteFood").value = member?.favorite_food || "";

  currentPhotoPath = member?.photo_url || null;

  if (currentPhotoPath) {
    const url = await getPhotoUrl(currentPhotoPath);

    if (url) {
      $("photoPreview").src = url;
      show("photoPreview");
      show("removePhotoBtn");
    }
  }

  message("formMessage", "");

  show("memberFormWrap");

  $("memberFormWrap").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

function closeMemberForm() {
  hide("memberFormWrap");
  $("memberForm").reset();
  resetPhotoControls();
  editingMemberId = null;
}

async function uploadMemberPhoto(memberId, file) {
  const extensions = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp"
  };

  const extension = extensions[file.type];

  const path =
    `${memberId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`;

  const { error } = await db.storage
    .from(PHOTO_BUCKET)
    .upload(path, file, {
      contentType: file.type,
      upsert: false
    });

  if (error) throw error;

  return path;
}

async function saveMember(event) {
  event.preventDefault();

  if (currentRole !== "admin") return;

  const payload = {
    full_name: $("fullName").value.trim(),
    date_of_birth: $("birthDate").value || null,
    height: $("height").value === "" ? null : Number($("height").value),
    weight: $("weight").value === "" ? null : Number($("weight").value),
    school_year: $("schoolYear").value.trim() || null,
    notes: $("notes").value.trim() || null,
    blood_type: $("bloodType").value || null,
    hobby: $("hobby").value.trim() || null,
    favorite_food: $("favoriteFood").value.trim() || null
  };

  if (!payload.full_name) {
    return message("formMessage", "اكتب الاسم أولاً.", true);
  }

  message("formMessage", "جاري حفظ البيانات...");

  let memberId = editingMemberId;

  if (memberId) {
    const { error } = await db
      .from("family_members")
      .update(payload)
      .eq("id", memberId);

    if (error) {
      return message("formMessage", "تعذر حفظ البيانات: " + error.message, true);
    }
  } else {
    const { data, error } = await db
      .from("family_members")
      .insert(payload)
      .select("id")
      .single();

    if (error) {
      return message("formMessage", "تعذر حفظ البيانات: " + error.message, true);
    }

    memberId = data.id;
    editingMemberId = memberId;
    $("memberId").value = memberId;
  }

  if (selectedPhotoFile) {
    try {
      const newPath = await uploadMemberPhoto(memberId, selectedPhotoFile);

      const { error } = await db
        .from("family_members")
        .update({ photo_url: newPath })
        .eq("id", memberId);

      if (error) {
        await db.storage.from(PHOTO_BUCKET).remove([newPath]);

        return message(
          "formMessage",
          "تم حفظ البيانات، لكن تعذر ربط الصورة: " + error.message,
          true
        );
      }

      if (currentPhotoPath) {
        await db.storage.from(PHOTO_BUCKET).remove([currentPhotoPath]);
      }

    } catch (error) {
      return message(
        "formMessage",
        "تم حفظ البيانات، لكن تعذر رفع الصورة: " + error.message,
        true
      );
    }
  } else if (removePhotoRequested && currentPhotoPath) {
    const oldPath = currentPhotoPath;

    const { error } = await db
      .from("family_members")
      .update({ photo_url: null })
      .eq("id", memberId);

    if (error) {
      return message("formMessage", "تعذر إزالة الصورة: " + error.message, true);
    }

    await db.storage.from(PHOTO_BUCKET).remove([oldPath]);
  }

  closeMemberForm();
  await loadMembers();
}

async function deleteMember(id) {
  if (
    currentRole !== "admin" ||
    !confirm("هل أنت متأكد من حذف بيانات هذا الفرد؟")
  ) return;

  const { data: member } = await db
    .from("family_members")
    .select("photo_url")
    .eq("id", id)
    .maybeSingle();

  const { error } = await db
    .from("family_members")
    .delete()
    .eq("id", id);

  if (error) {
    return alert("تعذر الحذف: " + error.message);
  }

  if (member?.photo_url) {
    await db.storage
      .from(PHOTO_BUCKET)
      .remove([member.photo_url]);
  }

  await loadMembers();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

window.addEventListener("DOMContentLoaded", init);
