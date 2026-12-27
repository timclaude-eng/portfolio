// Asks the AI for an answer in a fixed shape. Shared by Listing Helper and Enquiry Helper.
const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

// The AI sometimes fails or answers in the wrong shape, then works on a second try.
export async function ask(ai, system, user, schema, isValid) {
  for (let attempt = 1; ; attempt++) {
    try {
      const answer = await askOnce(ai, system, user, schema);
      if (!isValid(answer)) throw new Error("The AI returned an incomplete answer");
      return answer;
    } catch (err) {
      if (attempt === 2) throw err;
      console.warn("Trying again:", err.message);
    }
  }
}

async function askOnce(ai, system, user, schema) {
  const result = await ai.run(MODEL, {
    messages: [{ role: "system", content: system }, { role: "user", content: user }],
    response_format: { type: "json_schema", json_schema: schema },
    max_tokens: 500,
    temperature: 0.2,
  });
  return typeof result.response === "string" ? JSON.parse(result.response) : result.response;
}
