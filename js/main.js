import { getUser, getUserRepos } from "./api.js";

// Keep references to the existing HTML elements so we can update them later.
const searchForm = document.getElementById("search-form");
const usernameInput = document.getElementById("username");
const statusMessage = document.getElementById("status");
const loader = document.getElementById("loader");
const userProfile = document.getElementById("user-profile");
const results = document.getElementById("results");
const userRepo = document.getElementById("repositories");
const prevReposBtn = document.getElementById("prev-repos");
const nextReposBtn = document.getElementById("next-repos");
const repoPage = document.getElementById("repo-page");
const repoSort = document.getElementById("repo-sort");
const repoFilter = document.getElementById("repo-filter");
const examples = document.getElementById("examples");

// These variables survive between clicks. pageRepos holds only the current page.
const reposPerPage = 5;
let currentPage = 1;
let currentUsername = "";
let currentSort = repoSort.value;
let totalPages = 0;
let pageRepos = [];
let timerId;
let searchId = 0;

// textContent treats GitHub data as plain text, even if it includes HTML characters.
function makeElement(tag, text, className) {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
}

function makeLink(text, url) {
    const link = makeElement("a", text);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";
    return link;
}

function displayUserInfo(user) {
    const avatar = document.createElement("img");
    avatar.src = user.avatar_url;
    avatar.alt = `${user.login}'s avatar`;

    // Group related elements so CSS can move them together on smaller screens.
    const details = document.createElement("div");
    details.append(
        makeElement("h2", user.name || user.login),
        makeLink("@" + user.login + " ↗", user.html_url),
        makeElement("p", user.bio || "No bio available.")
    );
    const location = user.location || "Not specified";
    const company = user.company || "Not specified";
    details.append(makeElement("p", `Location: ${location} · Company: ${company}`, "muted"));

    const stats = makeElement("div", "", "stats");
    const counts = [
        ["Followers", user.followers],
        ["Following", user.following],
        ["Public repos", user.public_repos]
    ];
    counts.forEach(([label, count]) => {
        const stat = document.createElement("div");
        stat.append(makeElement("strong", count.toLocaleString()), label);
        stats.append(stat);
    });
    userProfile.replaceChildren(avatar, details, stats);
}

function displayError(error) {
    statusMessage.classList.add("error");
    if (error instanceof TypeError && error.message === "Failed to fetch") {
        statusMessage.textContent = "Unable to connect to GitHub. Please check your internet connection.";
    } else if (error.message === "Failed to fetch user: 404") {
        statusMessage.textContent = "User not found. Check the GitHub username and try again.";
    } else {
        statusMessage.textContent = error.message;
    }
}

// Both requests share a spinner and a status message. Only the latest search can clear them.
function setLoading(message) {
    const busy = Boolean(message);
    loader.hidden = !busy;
    if (busy) {
        statusMessage.classList.remove("error");
        statusMessage.textContent = message;
    } else if (!statusMessage.classList.contains("error")) {
        statusMessage.textContent = "";
    }
    repoSort.disabled = busy;
    repoFilter.disabled = busy || pageRepos.length === 0;
    prevReposBtn.disabled = busy || currentPage <= 1;
    nextReposBtn.disabled = busy || currentPage >= totalPages;
}

// Replace the current URL so typing a username doesn't fill the browser history.
function setProfileUrl(username) {
    const url = new URL(window.location.href);
    if (username) url.searchParams.set("user", username);
    else url.searchParams.delete("user");
    if (url.href !== window.location.href) history.replaceState(history.state, "", url);
}

function clearResults() {
    currentUsername = "";
    currentPage = 1;
    totalPages = 0;
    pageRepos = [];
    repoFilter.value = "";
    userProfile.replaceChildren();
    userRepo.replaceChildren();
    repoPage.textContent = "";
    results.hidden = true;
    document.body.classList.remove("has-user");
}

searchForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    // A manual click or Enter should cancel the scheduled automatic search.
    clearTimeout(timerId);
    const username = usernameInput.value.trim();
    const id = ++searchId;
    setProfileUrl(username);
    if (!username) {
        clearResults();
        displayError(new Error("Please enter a username."));
        setLoading("");
        return;
    }

    setLoading("Loading profile…");
    try {
        const user = await getUser(username);
        // Another search might have started while this function was paused at await.
        if (id !== searchId) return;
        clearResults();
        currentUsername = user.login;
        setProfileUrl(currentUsername);
        totalPages = Math.ceil(user.public_repos / reposPerPage);
        displayUserInfo(user);
        document.body.classList.add("has-user");
        results.hidden = false;
        if (totalPages > 0) {
            await loadReposPage(1);
        } else {
            displayRepos([]);
        }
    } catch (error) {
        if (id === searchId) {
            clearResults();
            displayError(error);
        }
    } finally {
        if (id === searchId) setLoading("");
    }
});

function displayRepos(repos) {
    userRepo.replaceChildren();
    if (repos.length === 0) {
        userRepo.textContent = pageRepos.length === 0
            ? "No public repositories."
            : "No matching repositories on this page.";
        return;
    }

    repos.forEach(repo => {
        const article = document.createElement("article");
        const heading = document.createElement("h3");
        heading.append(makeLink(repo.name + " ↗", repo.html_url));
        const description = makeElement("p", repo.description || "No description available.");
        const meta = makeElement("div", "", "meta");
        meta.append(
            makeElement("span", repo.language || "Language not specified", "language"),
            makeElement("span", `☆ ${repo.stargazers_count.toLocaleString()} stars`)
        );
        // GitHub includes the optional Website field in each repository response.
        // Only allow web links because repository owners supply this value.
        if (URL.canParse(repo.homepage)) {
            const website = new URL(repo.homepage);
            if (website.protocol === "https:" || website.protocol === "http:") {
                const siteLink = makeLink("Live site ↗", website.href);
                siteLink.setAttribute("aria-label", `Live site for ${repo.name} (opens in a new tab)`);
                meta.append(siteLink);
            }
        }
        article.append(heading, description, meta);
        userRepo.append(article);
    });
}

// A default parameter uses the saved sort when Next or Previous passes only a page.
async function loadReposPage(page = currentPage, sort = currentSort) {
    const id = searchId;
    setLoading("Loading repositories…");
    try {
        const repos = await getUserRepos(currentUsername, page, reposPerPage, sort);
        if (id !== searchId) return;
        // Commit the requested page only after success. Errors leave the old cards in place.
        currentPage = page;
        currentSort = sort;
        pageRepos = repos;
        filterRepos();
        repoPage.textContent = `Page ${currentPage} of ${totalPages}`;
    } catch (error) {
        if (id !== searchId) return;
        repoSort.value = currentSort;
        displayError(error);
    } finally {
        if (id === searchId) setLoading("");
    }
}

nextReposBtn.addEventListener("click", () => loadReposPage(currentPage + 1));
prevReposBtn.addEventListener("click", () => loadReposPage(currentPage - 1));
repoSort.addEventListener("change", () => loadReposPage(1, repoSort.value));

// Filtering is local. Reuse this function after pagination and when the user types.
function filterRepos() {
    const query = repoFilter.value.trim().toLowerCase();
    const matches = pageRepos.filter(repo => repo.name.toLowerCase().includes(query));
    displayRepos(matches);
}
repoFilter.addEventListener("input", filterRepos);

// Debounce: each keystroke cancels the previous timer. Only a pause submits the form.
usernameInput.addEventListener("input", function () {
    clearTimeout(timerId);
    if (!usernameInput.value.trim()) {
        searchId++;
        setProfileUrl("");
        clearResults();
        statusMessage.classList.remove("error");
        setLoading("");
        return;
    }
    timerId = setTimeout(() => searchForm.requestSubmit(), 500);
});

// One listener handles all suggested usernames using event bubbling.
examples.addEventListener("click", function (event) {
    if (event.target.tagName !== "BUTTON") return;
    usernameInput.value = event.target.textContent;
    searchForm.requestSubmit();
    usernameInput.focus();
});

// Reuse the normal search flow for a shared profile link.
const sharedUser = new URLSearchParams(window.location.search).get("user")?.trim();
if (sharedUser) {
    usernameInput.value = sharedUser;
    searchForm.requestSubmit();
}
