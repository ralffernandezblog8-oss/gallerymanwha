
const gallery = document.getElementById("gallery");
const photoForm = document.getElementById("photoForm");
const statusText = document.getElementById("status");

let storageFolder = null;
let photos = [];
let selectedPhotos = [];
let currentMode = "";
let editingId = null;

const DB_FILE = "gallery-data.json";

function createId() {
    return Date.now().toString() + Math.random().toString(16).slice(2);
}

// SELECT STORAGE
async function selectStorage() {
    if (!window.showDirectoryPicker) {
        alert("Please use Google Chrome or Microsoft Edge.");
        return;
    }

    try {
        storageFolder = await window.showDirectoryPicker({
            mode: "readwrite"
        });

        await loadGallery();
        statusText.textContent = "Storage folder selected successfully.";
    } catch (error) {
        statusText.textContent = "Storage selection cancelled.";
    }
}

// SAVE GALLERY DATA
async function saveGallery() {
    if (!storageFolder) return;

    const fileHandle = await storageFolder.getFileHandle(DB_FILE, {
        create: true
    });

    const writable = await fileHandle.createWritable();
    await writable.write(JSON.stringify(photos, null, 2));
    await writable.close();
}

// LOAD GALLERY DATA
async function loadGallery() {
    photos = [];

    try {
        const fileHandle = await storageFolder.getFileHandle(DB_FILE);
        const file = await fileHandle.getFile();
        const data = JSON.parse(await file.text());

        photos = Array.isArray(data) ? data : [];
    } catch (error) {
        photos = [];
    }

    await renderGallery();
}

// GET IMAGE
async function getImageURL(fileName) {
    const handle = await storageFolder.getFileHandle(fileName);
    const file = await handle.getFile();

    return URL.createObjectURL(file);
}

// ADD PHOTO
async function addPhoto(name, file) {
    const id = createId();
    const extension = file.name.split(".").pop();
    const fileName = id + "." + extension;

    const imageHandle = await storageFolder.getFileHandle(fileName, {
        create: true
    });

    const writable = await imageHandle.createWritable();
    await writable.write(file);
    await writable.close();

    photos.push({
        id: id,
        name: name,
        fileName: fileName
    });

    await saveGallery();
}

// DISPLAY PHOTOS
async function renderGallery() {
    gallery.innerHTML = "";

    for (const photo of photos) {
        const card = document.createElement("div");
        card.className = "card";

        if (selectedPhotos.includes(photo.id)) {
            card.classList.add("selected");
        }

        const img = document.createElement("img");

        try {
            img.src = await getImageURL(photo.fileName);
        } catch (error) {
            img.alt = "Image unavailable";
        }

        const name = document.createElement("div");
        name.className = "photo-name";
        name.textContent = photo.name;

        card.appendChild(img);
        card.appendChild(name);

        card.addEventListener("click", () => {
            if (currentMode === "edit") {
                openEditForm(photo);
            } else if (currentMode === "delete") {
                toggleSelection(photo.id);
            }
        });

        gallery.appendChild(card);
    }
}

// SELECT PHOTOS
function toggleSelection(id) {
    if (selectedPhotos.includes(id)) {
        selectedPhotos = selectedPhotos.filter(item => item !== id);
    } else {
        selectedPhotos.push(id);
    }

    renderGallery();
    updateSelectionText();
}

function updateSelectionText() {
    document.getElementById("selectionText").textContent =
        selectedPhotos.length + " photo(s) selected.";
}

// OPEN FORM
function openForm(title) {
    photoForm.classList.remove("hidden");
    document.getElementById("formTitle").textContent = title;
}

function closeForm() {
    photoForm.classList.add("hidden");
    document.getElementById("photoName").value = "";
    document.getElementById("photoFile").value = "";
    editingId = null;
}

// EDIT PHOTO
function openEditForm(photo) {
    editingId = photo.id;

    document.getElementById("photoName").value = photo.name;
    document.getElementById("photoFile").value = "";

    openForm("Edit Photo");
}

// START SELECTION
function startSelection(mode) {
    if (!storageFolder) {
        alert("Please select storage folder first.");
        return;
    }

    closeForm();

    currentMode = mode;
    selectedPhotos = [];

    document.getElementById("selectionPanel").classList.remove("hidden");

    document.getElementById("selectionText").textContent =
        mode === "edit"
        ? "Select one photo to edit."
        : "Select the photos you want to delete.";

    renderGallery();
}

// DELETE PHOTOS
async function deleteSelectedPhotos() {
    for (const id of selectedPhotos) {
        const photo = photos.find(item => item.id === id);

        if (photo) {
            try {
                await storageFolder.removeEntry(photo.fileName);
            } catch (error) {
                console.warn("Could not delete image file:", error);
            }
        }
    }

    photos = photos.filter(photo => !selectedPhotos.includes(photo.id));

    await saveGallery();
    stopSelection();
}

// CANCEL SELECTION
function stopSelection() {
    currentMode = "";
    selectedPhotos = [];

    document.getElementById("selectionPanel").classList.add("hidden");

    renderGallery();
}

// BUTTON EVENTS
document.getElementById("storageBtn").addEventListener("click", selectStorage);

document.getElementById("addBtn").addEventListener("click", () => {
    if (!storageFolder) {
        alert("Please select storage folder first.");
        return;
    }

    stopSelection();
    closeForm();
    openForm("Add Photo");
});

document.getElementById("editBtn").addEventListener("click", () => {
    startSelection("edit");
});

document.getElementById("deleteBtn").addEventListener("click", () => {
    startSelection("delete");
});

// SAVE OR UPDATE PHOTO
document.getElementById("saveBtn").addEventListener("click", async () => {
    if (!storageFolder) return;

    const name = document.getElementById("photoName").value.trim();
    const file = document.getElementById("photoFile").files[0];

    if (!name) {
        alert("Please enter a photo name.");
        return;
    }

    try {
        if (editingId) {
            const photo = photos.find(item => item.id === editingId);

            if (file) {
                const oldFileName = photo.fileName;
                const extension = file.name.split(".").pop();
                const newFileName = photo.id + "." + extension;

                const handle = await storageFolder.getFileHandle(newFileName, {
                    create: true
                });

                const writable = await handle.createWritable();
                await writable.write(file);
                await writable.close();

                photo.fileName = newFileName;

                if (oldFileName !== newFileName) {
                    await storageFolder.removeEntry(oldFileName);
                }
            }

            photo.name = name;

        } else {
            if (!file) {
                alert("Please select a photo.");
                return;
            }

            await addPhoto(name, file);
        }

        await saveGallery();

        closeForm();
        stopSelection();
        await renderGallery();

        statusText.textContent = "Gallery saved successfully.";

    } catch (error) {
        alert("Unable to save photo: " + error.message);
    }
});

// CANCEL FORM
document.getElementById("cancelBtn").addEventListener("click", closeForm);

// CONFIRM DELETE
document.getElementById("confirmBtn").addEventListener("click", async () => {
    if (currentMode === "delete") {
        if (selectedPhotos.length === 0) {
            alert("Please select at least one photo.");
            return;
        }

        if (confirm("Are you sure you want to delete the selected photos?")) {
            await deleteSelectedPhotos();
            statusText.textContent = "Selected photos deleted.";
        }
    }
});

// CANCEL SELECTION
document.getElementById("cancelSelectionBtn").addEventListener("click", stopSelection);
