# Writing suggestions

Use highlights to review individual phrases and the reading grade to compare drafts.

## Highlights

Change the first sentence to “Sam wrote the letter.” The blue highlight disappears when you switch from passive to active voice.

```example
The letter was written by Sam. He carefully folded the paper and tucked it into a very small envelope before sealing it.
```

In your document, click a highlight to read the suggestion. Keep the original wording if it works better for your reader.

Writing checks and the reading grade skip Markdown code blocks tagged with programming languages such as `ts` or `python`. To check a whole passage inside a code block, leave it untagged or label it `text`.

Inline code counts as one simple word, as does an MDX expression such as `{props.name}`. It gets no suggestions of its own, even from your custom checks, and a long name won’t raise the grade of a sentence.

HTML tags and comments don’t count toward the grade or get suggestions. The text between tags is still checked.

In YAML frontmatter and blocks tagged `yaml`, `yml` or `json`, gt.page checks text values that look like prose, even inside lists and nested objects. It skips field names, comments and single words. Highlights appear in the original source.

## Reading grade

The grade estimates how difficult a passage is to read, from 1 to 18. A higher score means a harder read. It can help you compare drafts. It doesn’t measure the quality of your writing.

## Reading target and rules

Open the grade at the top right and choose **Manage rules**. Under **Sentence difficulty**, choose **Accessible** (grades 8 and 12), **Normal** (10 and 14, the default) or **Technical** (14 and 18).

To set your own grades, drag the left handle for **Hard to read** and the right handle for **Very hard to read**. You can also tab to either handle and use the arrow keys. For example, if you choose 8 and 11, sentences at grades 8–10 get a **Hard to read** highlight and those at grades 11–18 get a **Very hard to read** highlight.

Both highlights require at least 12 words in a sentence. Shorter sentences still count toward the grade and can get other suggestions, such as the passive voice highlight above.

Turn individual suggestions on or off under **Checks**. Your settings apply across documents in this browser and leave the grade unchanged.
