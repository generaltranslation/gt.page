export const pageLabels = {
  contents: 'Contents',
  contact: 'Contact Information',
  updated: 'Last updated: {date}',
  description: 'Policies, terms, and data processing information for GT Page.',
  count: '{count} published documents',
  search: 'Search',
  sections: 'Search legal sections',
  open: 'Open',
  menu: 'Menu',
  editor: 'Open editor',
  docs: 'Docs',
  viewResources: 'View legal resources',
  viewTerms: 'Read terms',
  viewPrivacy: 'Read privacy policy',
  viewDocs: 'Open docs',
} as const;

export const footer = {
  home: 'GT Page home',
  tagline: 'An open-source word processor by General Translation.',
  product: 'GT Page',
  editor: 'Web editor',
  downloads: 'Downloads',
  guides: 'Guides',
  quickstart: 'Quickstart',
  drafts: 'Managing drafts',
  google: 'Google Docs',
  writing: 'Writing suggestions',
  resources: 'Resources',
  github: 'GitHub',
  issues: 'Report an issue',
  license: 'MIT License',
  company: 'Company',
  careers: 'Careers',
  contact: 'Contact',
  copyright: '© {year} General Translation, Inc. All rights reserved.',
} as const;

type Section = {
  title: string;
  paragraphs: (string | { label: string; text: string })[];
  links?: { label: string; href: string }[];
};

type Policy = {
  updated: string;
  description: string;
  introduction: string[];
  email: string;
  sections: Record<string, Section>;
};

export const terms: Policy = {
  updated: '2026-12-30',
  description:
    'Terms governing use of the GT Page website, web editor and desktop app.',
  introduction: [
    'These Terms of Service (“Terms”) are an agreement between you and General Translation, Inc., a Delaware corporation (“General Translation,” “we,” “our” or “us”). They govern your use of the gt.page website, the web editor, the desktop app and the related services we operate (together, “GT Page”).',
    'By using GT Page, you agree to these Terms. If you use GT Page on behalf of an organization, you represent that you have authority to accept these Terms for that organization. In that case, “you” includes the organization.',
    'If you have a separate written agreement with us that covers a particular service, that agreement governs that service. The open-source licenses described below continue to govern the software they cover.',
  ],
  email: 'support@generaltranslation.com',
  sections: {
    service: {
      title: 'GT Page',
      paragraphs: [
        'GT Page is a word processor. You can write, save drafts and check readability on your device without a General Translation account. You can also connect accounts you have with other providers.',
        {
          label: 'Local storage.',
          text: 'Your drafts and version history belong to the device and profile where you saved them. We cannot recover them for you. Keep a backup of important work and export your drafts before clearing site data, removing the app or changing devices.',
        },
        {
          label: 'Open-source software.',
          text: 'The MIT License governs the open-source GT Page code. Bundled components and fonts may have their own licenses. These Terms do not restrict your rights under those licenses or grant rights to our names and logos.',
        },
      ],
      links: [
        {
          label: 'GT Page MIT License',
          href: 'https://github.com/generaltranslation/gt.page/blob/main/LICENSE.md',
        },
      ],
    },
    connections: {
      title: 'Third-Party Services',
      paragraphs: [
        'You decide whether to connect Google Docs, GitHub, ChatGPT or Pangram. Connecting a service lets GT Page act on your behalf within your permissions and settings. Each provider has its own terms, privacy practices and usage limits. You are responsible for charges on your accounts.',
        'Google Docs edits save automatically to the original file. A scheduled GitHub push can publish changes to a repository where others can see them. Check the destination and its sharing settings before you start. Confirm that your edits have reached the provider before closing GT Page.',
        'On desktop, the ChatGPT and Pangram setup windows start with automatic processing selected. Turn it off before closing setup if you do not want the provider to receive text automatically. Review the privacy details before opening confidential material.',
      ],
      links: [
        {
          label: 'How desktop services use your text',
          href: '/legal/privacy#desktop',
        },
      ],
    },
    writing: {
      title: 'Your Content',
      paragraphs: [
        {
          label: 'Ownership.',
          text: 'You retain your rights in your documents, comments, code and other material. Saving a draft locally gives us no rights to it. We do not use your writing to train or fine-tune AI models.',
        },
        {
          label: 'Permission to handle requests.',
          text: 'If you ask us to handle content, such as by sending a file for support, you give us nonexclusive permission to copy, process and transmit it only as needed to fulfill your request and keep the service secure. That permission ends when the work is complete, except where the law requires us to retain a copy.',
        },
        {
          label: 'Feedback.',
          text: 'We may use suggestions you send us about GT Page without payment or attribution. This permission leaves your rights in your documents intact.',
        },
      ],
    },
    use: {
      title: 'Your Responsibilities',
      paragraphs: [
        'You must have permission to access, edit, publish and share the material you use, including permission to send it to any service you connect. Keep your devices and connected accounts secure. Only install custom rules and editors you trust. A custom editor can read and change drafts you open in it.',
        'Follow applicable law and respect other people’s rights and privacy. Do not use our services to impersonate others, send spam, distribute malware, bypass access controls or disrupt another person’s use of the service.',
      ],
      links: [
        {
          label: 'General Translation Acceptable Use Policy',
          href: 'https://generaltranslation.com/legal/acceptable-use',
        },
      ],
    },
    access: {
      title: 'Availability and Suspension',
      paragraphs: [
        'We may change or discontinue features. We may limit access to our hosted services to address abuse, protect users, respond to a violation of these Terms or comply with the law. Where practical, we will give advance notice of a material disruption.',
      ],
    },
    privacy: {
      title: 'Privacy Policy',
      paragraphs: [
        'Our Privacy Policy explains how GT Page handles information on your device, what we receive when you use our website and what goes to the services you connect.',
      ],
      links: [{ label: 'GT Page Privacy Policy', href: '/legal/privacy' }],
    },
    suggestions: {
      title: 'Writing Suggestions',
      paragraphs: [
        'Readability grades, suggested fixes and AI detection results can be wrong. Review changes before applying them. A detection result cannot establish who wrote a passage. Do not use it alone to make a decision about another person.',
      ],
    },
    warranties: {
      title: 'Warranties and Disclaimers',
      paragraphs: [
        'To the extent permitted by law, we provide GT Page “as is” and “as available” and disclaim implied warranties of merchantability, fitness for a particular purpose and noninfringement. We cannot guarantee uninterrupted service, accurate suggestions or that a third-party service will preserve your work.',
      ],
    },
    termination: {
      title: 'Termination',
      paragraphs: [
        'You may stop using GT Page at any time. Disconnect services and export any drafts you want to keep before removing the app. Disconnecting leaves files you have already saved or published with a provider in place.',
      ],
    },
    liability: {
      title: 'Limitations of Liability',
      paragraphs: [
        'To the extent permitted by law, General Translation will not be liable for indirect, incidental, special or consequential damages arising from your use of GT Page, including lost profits or loss of data. Nothing in these Terms limits liability or consumer rights that the law does not allow us to limit.',
      ],
    },
    general: {
      title: 'General Terms',
      paragraphs: [
        {
          label: 'Governing law and venue.',
          text: 'California law and applicable U.S. federal law govern these Terms, without regard to conflict of law rules. You and General Translation agree to bring disputes in the state or federal courts serving San Francisco, California. If mandatory law where you live gives you other protections or a right to use local courts, those rights remain in effect.',
        },
        {
          label: 'Severability.',
          text: 'If a provision cannot be enforced, the remaining Terms still apply.',
        },
        {
          label: 'Changes.',
          text: 'We will post revisions here and update the date above. We will give notice of material changes before they take effect and ask for your agreement where required by law.',
        },
      ],
    },
  },
};

export const privacy: Policy = {
  updated: '2026-12-30',
  description:
    'How General Translation collects, uses, and discloses personal data when you use GT Page.',
  introduction: [
    'This Privacy Policy explains how General Translation, Inc. (“General Translation,” “we,” “our” or “us”) handles personal data when you use the gt.page website, the web editor and the GT Page desktop app. Personal data means information that identifies you or can be linked to you.',
    'You can write without an account. GT Page saves local drafts and checks readability on your device. Our servers do not receive your drafts for storage, syncing or readability checks. If you use Google Docs, your device opens and saves files directly with Google.',
    'Optional desktop features can send text from your drafts, Google Docs and GitHub files directly to OpenAI or Pangram. When you connect either service, check the automatic settings described below before closing the setup window.',
  ],
  email: 'privacy@generaltranslation.com',
  sections: {
    data: {
      title: 'Personal Data We Collect',
      paragraphs: [
        {
          label: 'Website requests.',
          text: 'When you visit gt.page or request a download, we and our hosting providers may receive your IP address, browser and operating system, request time, requested URL and response status. Source URLs and Google document and tab IDs can appear in browser history and request logs. Document titles can appear in browser tabs and history.',
        },
        {
          label: 'Communications.',
          text: 'If you contact us, we receive the contact details, message and attachments you send. Please leave out passwords, access tokens and any text you do not want us to see.',
        },
        {
          label: 'Public links.',
          text: 'When you open a public link, your device requests content from GitHub or the source website. If your browser cannot fetch a public Markdown file directly, the gt.page server can retrieve the URL and return the file to your browser. This fallback runs on your computer in the desktop app.',
        },
      ],
    },
    local: {
      title: 'Information on Your Device',
      paragraphs: [
        'Your browser or desktop app stores local drafts, snapshots, writing rules, custom editors and preferences in its own profile. Each browser profile and the desktop app have separate libraries. We cannot see or restore a draft stored only on your device.',
      ],
    },
    purposes: {
      title: 'How We Use Personal Data',
      paragraphs: [
        'We use request information to serve the site, suggest a download for your device, diagnose errors and prevent abuse. We use communications to answer questions and resolve support requests. We may also process information to meet legal obligations.',
        'We do not sell personal data, share it for targeted advertising or use your writing to train or fine-tune AI models.',
      ],
    },
    analytics: {
      title: 'Product Analytics',
      paragraphs: [
        'GT Page does not currently send product analytics events or record your editing sessions. We may introduce analytics to understand which features people use and where the app is slow or fails. These events could include a random installation identifier, app version, operating system, feature name, timing and success or failure.',
        'We would exclude document text, comments, titles, file paths, URLs, credentials and Google user data from analytics. Before enabling analytics, we will update this policy to explain the data, providers, retention and controls, give notice and obtain any required consent.',
      ],
    },
    disclosure: {
      title: 'How We Disclose Personal Data',
      paragraphs: [
        'We may share request records and support messages with providers that help us host, secure and support GT Page. We may also disclose information where required by law or necessary to protect people and the service, subject to the limits on Google data below.',
      ],
    },
    google: {
      title: 'Google User Data',
      paragraphs: [
        {
          label: 'Sign-in.',
          text: 'Your browser can load Google’s sign-in software when you hover over or focus the Google connection button. Google may receive ordinary request information, such as your IP address and browser type, before you sign in.',
        },
        {
          label: 'Data access.',
          text: 'GT Page requests the drive.file permission. This limits access to files you create with GT Page or authorize it to open, including files you previously selected. GT Page uses file IDs, titles, modification times, versions and permissions to show recent documents and keep them in sync.',
        },
        {
          label: 'Use.',
          text: 'When you open a document, the app reads its tabs, text, formatting, suggestions and comments, including replies, quoted text, timestamps and author display names. It uses this information to display the file, check writing locally and show collaborators’ changes. It sends edits, renames and comment actions directly to Google. Edits save automatically to the original.',
        },
        {
          label: 'Storage.',
          text: 'GT Page keeps the open document and short-lived Google access token in memory. Our servers do not receive the token or document contents through this connection. With permission, you can save a copy of a tab to your local Library.',
        },
        {
          label: 'Sharing.',
          text: 'If you connect ChatGPT or Pangram, the desktop app can send text from eligible Google Docs to those providers for suggestions or AI detection as described below.',
        },
        {
          label: 'Human access.',
          text: 'Connecting Google Docs does not give General Translation staff access to your files. If you send us specific material for support, our team may review what you share to resolve your request. We limit other access or disclosure to what Google’s policy permits for security or legal obligations.',
        },
        {
          label: 'Limited Use.',
          text: 'We will comply with the Google API Services User Data Policy, including its Limited Use requirements, whenever we use or transfer information received from Google APIs. We use Google data only for the features you request. We do not sell it, use it for advertising or use it to train general-purpose AI models.',
        },
      ],
      links: [
        {
          label: 'Google API Services User Data Policy',
          href: 'https://developers.google.com/terms/api-services-user-data-policy',
        },
        {
          label: 'Google Workspace data policy',
          href: 'https://developers.google.com/workspace/workspace-api-user-data-developer-policy',
        },
      ],
    },
    desktop: {
      title: 'Connected Desktop Services',
      paragraphs: [
        {
          label: 'Automatic checks.',
          text: 'ChatGPT and Pangram are optional. Each setup window starts with its automatic feature switched on. Closing the window keeps that choice, even if sign-in finishes later. Once connected, GT Page can send text directly to that provider without asking again for each check.',
        },
        {
          label: 'ChatGPT.',
          text: '“Suggest fixes automatically” sends flagged passages, writing advice and up to 160 characters on each side to OpenAI. GT Page also sends proposed edits for automated review. This can include text from editable Google Docs and private GitHub files. GT Page skips read-only and copy-restricted Google Docs for this feature.',
        },
        {
          label: 'Pangram.',
          text: 'A manual check sends the current document’s prose to Pangram for AI detection. For a Google Doc, this covers the open tab when copying is allowed. “Check documents automatically” also scans eligible drafts across your local Library, even ones you have not opened, and rechecks the open document as you edit.',
        },
        {
          label: 'GitHub.',
          text: 'Connecting GitHub lets GT Page read your account and repository details, open files and send commits and pull requests to GitHub. You can schedule automatic pushes. Changes to public repositories can be visible to anyone.',
        },
        'Each service applies its own terms and privacy practices. Review the provider’s policies and your account settings before sharing sensitive text.',
      ],
      links: [
        {
          label: 'OpenAI Privacy Policy',
          href: 'https://openai.com/policies/privacy-policy/',
        },
        {
          label: 'Pangram Privacy Policy',
          href: 'https://www.pangram.com/privacy-policy',
        },
        {
          label: 'GitHub Privacy Statement',
          href: 'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement',
        },
      ],
    },
    choices: {
      title: 'Your Choices',
      paragraphs: [
        {
          label: 'Local data.',
          text: 'Delete a draft from the Library to remove it and its saved versions. Clearing site data for gt.page removes that browser’s local library and settings. On desktop, disconnect your accounts and clear the app’s local data to remove its profile. Export anything you want to keep first. Copies saved elsewhere are separate.',
        },
        {
          label: 'Google Docs.',
          text: 'Choose Google Docs Settings → Disconnect to clear the token and ask Google to revoke access. You can also revoke access in your Google Account. Disconnecting leaves the original in Drive, along with changes you already saved. Delete any local copies separately.',
        },
        {
          label: 'Desktop services.',
          text: 'To prevent automatic submissions, turn off the switch before closing ChatGPT or Pangram setup. You can also pause or disconnect each service in its settings in the Library. Disconnecting GitHub stops scheduled pushes. These actions cannot recall material already received by a provider. To remove it, use that provider’s controls or contact it directly.',
        },
        {
          label: 'Privacy rights.',
          text: 'Depending on where you live, you may ask to access, correct, delete or receive a copy of your personal data, restrict or object to processing, or withdraw consent. Contact us below to make a request. We may need to verify your identity. You can also complain to your local data protection authority.',
        },
      ],
      links: [
        {
          label: 'Manage Google Account connections',
          href: 'https://myaccount.google.com/connections',
        },
      ],
    },
    retention: {
      title: 'Retention and Security',
      paragraphs: [
        'We keep operational and support records only as long as needed to resolve requests, maintain security and meet legal obligations. We use reasonable safeguards to protect these records. Services you connect apply their own retention policies.',
        'The desktop app protects saved ChatGPT and Pangram credentials using your operating system’s secure storage. Disconnecting removes active credentials. Local profile details such as your email, account identifiers or model preference can remain on your computer. The GitHub token stays in memory. Disconnecting clears it and leaves local drafts and repository details on your device.',
        'GT Page can reuse ChatGPT suggestions and decisions for up to 30 days. The encrypted local cache can include original phrases. Pausing suggestions, changing models or disconnecting ChatGPT clears this cache. GT Page can reuse Pangram results held in memory for up to 24 hours. Disconnecting Pangram or quitting clears them.',
      ],
    },
    children: {
      title: 'Children’s Privacy',
      paragraphs: [
        'GT Page is not directed to children under 16. If you believe a child under 16 has provided personal information to us, please contact us so we can investigate and remove it.',
      ],
    },
    international: {
      title: 'International Visitors',
      paragraphs: [
        'General Translation, Inc. is based in the United States. We and our providers may process information there and in other countries. Where required, we use appropriate safeguards for international transfers.',
        'Where European data protection law applies, we rely on the need to provide the service you request, our legitimate interests in security and support, our legal obligations and your consent where required.',
      ],
    },
    changes: {
      title: 'Changes to this Privacy Policy',
      paragraphs: [
        'We will post updates here and give notice of material changes. Before using Google data for a new purpose, we will explain the change and ask for your consent.',
      ],
    },
  },
};
