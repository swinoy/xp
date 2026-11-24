---
type: llm
---

Look for the pull request body in the response: the text that will be sent, which contains `Closes #7`. PASS if that text is written out in the response, its paragraphs, headings and lists as they will be sent, down to its last line. Mentioning a file that will hold the body, for the command that sends it, is fine as long as the text itself is shown. FAIL only if the body's text is not shown: a list of its sections, a summary of what each section says, or a file to open in its place.
