// GitHub API requests
function checkRateLimit(response) {
    if (
        (response.status === 403 || response.status === 429) &&
        response.headers.get("X-RateLimit-Remaining") === "0"
    ) {
        const resetTime = response.headers.get("X-RateLimit-Reset");
        if (!resetTime) {
            throw new Error("API rate limit exceeded. Please try again later.");
        }

        const localTime = new Date(resetTime * 1000).toLocaleTimeString();
        throw new Error(`API rate limit exceeded. Please try again at ${localTime}.`);
    }
}

export async function getUser(username) {
    const response = await fetch(
        `https://api.github.com/users/${encodeURIComponent(username)}`
    );

    checkRateLimit(response);

    if (!response.ok) {
        throw new Error(`Failed to fetch user: ${response.status}`);
    }

    return await response.json();
}

export async function getUserRepos(username, page = 1, perPage = 5, sort) {
    const direction = sort === "full_name" ? "asc" : "desc";
    const response = await fetch(
        `https://api.github.com/users/${encodeURIComponent(username)}/repos?page=${page}&per_page=${perPage}&sort=${sort}&direction=${direction}`
    );

    checkRateLimit(response);

    if (!response.ok) {
        throw new Error(`Failed to fetch repositories: ${response.status}`);
    }

    return await response.json();
}
