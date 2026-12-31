# Writing suggestions

Use highlights to review individual phrases and the reading grade to compare drafts.

## Highlights

Change the first sentence to “Sam wrote the letter.” The blue highlight disappears when you switch from passive to active voice.

```example
The letter was written by Sam. He carefully folded the paper and tucked it into a very small envelope before sealing it.
```

In your document, click a highlight to read the suggestion. To keep your wording, click **Dismiss comment** (×) in the top right of the card. This hides just that comment and its highlight until you change the flagged text or reopen the document. Your reading grade stays the same.

Writing checks and the reading grade skip Markdown code blocks tagged with programming languages such as `ts` or `python`. To check a whole passage inside a code block, leave it untagged or label it `text`.

Inline code counts as one simple word, as does an MDX expression such as `{props.name}`. It gets no suggestions of its own, even from your custom checks, and a long name won’t raise the grade of a sentence.

HTML tags and comments don’t count toward the grade or get suggestions. The text between tags is still checked.

In YAML frontmatter and blocks tagged `yaml`, `yml` or `json`, GT Page checks text values that look like prose, even inside lists and nested objects. It skips field names, comments and single words. Highlights appear in the original source.

## Check with Pangram

In the desktop Library, choose **Connect Pangram** and approve access in your browser. While you wait, you can keep writing or cancel sign-in with the × beside **Finish in browser**.

Once Pangram confirms access, GT Page opens a setup window with **Check documents automatically** on. Checks start when you close the window. To connect without automatic checks, turn the switch off first.

Each new scan sends prose from your document to Pangram and uses your account’s [Pangram API credits](https://www.pangram.com/solutions/mcp). For Google Docs, the check covers the open tab and requires permission to copy.

Open **Pangram Settings** in the Library. To change automatic checks, use the **Check documents automatically** switch and choose **Save changes**. When automatic checks start, GT Page checks the current document. It then checks each document you open. Two seconds after you stop editing, it rechecks your changes. Documents you haven’t opened aren’t sent.

To use fewer credits, a recheck sends the paragraphs you changed and whole paragraphs around them, about 500 words in total. Flags elsewhere stay in place. GT Page rechecks the whole document if it has fewer than 600 words or your edits span most of it. Pangram can score an excerpt differently from the full document. Reopen a document to check all of it again.

GT Page starts up to 24 new scans per minute. If you reach the limit, the next check waits. GT Page can reuse recent results for unchanged text while the app stays open.

While a check is due or running, the suggestions show **Checking with Pangram**. During a recheck, this note appears beside the passages being checked. Select a **Likely AI-generated** note with the orange fox to see the highlighted passage. Each note shows [Pangram’s confidence](https://www.pangram.com/research/model-card/pangram-4-2) when available. The percentage estimates how much of that passage Pangram classified correctly. Pangram can make mistakes. Review the text in context before drawing conclusions about who wrote it. The flag leaves your document and reading grade unchanged.

Choose **Pangram Settings → Cancel check** to stop the current scan. To pause automatic checks, clear **Check documents automatically** and save. To sign out, choose **Pangram Settings → Disconnect**.

## Suggested fixes with ChatGPT

In the desktop Library, choose **Connect ChatGPT** and approve access in your browser. While you wait, you can keep writing or cancel sign-in with the × beside **Finish in browser**.

Once ChatGPT confirms access, GT Page opens a setup window with **Suggest fixes automatically** on. Suggestions start when you close the window. To connect without sharing text, turn the switch off first.

With fixes enabled, GT Page looks for a saved result when a built-in check finds an issue. To get a new fix, GT Page sends the highlighted passage and nearby text to OpenAI. For short drafts this happens automatically, even if suggestions are hidden. Requests count toward your ChatGPT plan limits or credits.

**For long drafts or many comments, choose Suggest fix under a comment.** At 40 eligible comments or about 40,000 characters, GT Page waits for you to request each new fix. You can paste a whole manuscript and read the local writing notes without starting a series of ChatGPT requests. Asking for one fix also covers its review and any revisions.

Refreshing or reopening a document reuses saved fixes for unchanged passages. GT Page checks each saved fix in context on your computer before showing it. A changed passage or different writing settings can require a new request. The encrypted cache on your computer holds up to 2,048 results or 2 MiB. Results expire after 30 days. Pausing automatic fixes, changing the model setting or disconnecting clears the cache.

As you type, local checks keep running. GT Page waits for a two-second pause before requesting automatic fixes and spaces requests further apart if you keep editing. Across all documents, GT Page makes up to 24 requests per minute for drafting, review and retries. Extra requests wait until a slot opens. Dismiss a comment before its request starts to skip that fix.

GT Page checks each proposed rewrite in context with your enabled writing checks. It sends the result back to ChatGPT for review. ChatGPT can revise the wording as often as needed. Each round uses your plan. You’ll see a fix only when it resolves the original issue, creates no new issues under the built-in checks and ChatGPT approves it. If ChatGPT declines or repeats a draft, the original comment stays without a fix.

Click a highlight and read the **Suggested fix** below the comment. For example, ChatGPT may split a long sentence into shorter ones. If a fix needs nearby words, the card shows the full phrase it will replace. Click anywhere below the divider in the **Suggested fix** section to apply the edit. You can undo the change. If you prefer the original, keep writing.

Once you’ve signed in, choose **ChatGPT Settings** in the Library to manage your account. You can choose the latest available Astra, Sol, Terra or Luna model. **Automatic** uses the newest Sol on your plan for drafting and reviewing fixes. If Sol is unavailable, GT Page uses the account default or the first current model OpenAI lists. Choosing a specific model overrides this setting. Cost labels compare usage per token. To pause suggestions, turn off **Suggest fixes automatically** and save your changes. You can also manage usage or disconnect. The writing checks and reading grade still work offline.

## Reading grade

The grade estimates how difficult a passage is to read, from 1 to 18. A higher score means a harder read. It can help you compare drafts. It doesn’t measure the quality of your writing.

## Reading target and rules

Open the grade at the top right and choose **Manage rules**. Under **Sentence difficulty**, choose **Accessible** (grades 8 and 12), **Normal** (10 and 14, the default) or **Technical** (14 and 18).

To set your own grades, drag the left handle for **Hard to read** and the right handle for **Very hard to read**. You can also tab to either handle and use the arrow keys. For example, if you choose 8 and 11, sentences at grades 8–10 get a **Hard to read** highlight and those at grades 11–18 get a **Very hard to read** highlight.

Both highlights require at least 12 words in a sentence. Shorter sentences still count toward the grade and can get other suggestions, such as the passive voice highlight above.

Turn individual suggestions on or off under **Checks**. If you previously saved custom checks, you can manage them here too. These checks run locally as you type. Your settings apply across documents in this Library and leave the grade unchanged.
