'use client'

// Simplified i18n for admin — English with minimal profile translations
const t = {
  profile: {
    tabs: { about: 'About', credentials: 'Credentials', practice: 'Practice', publications: 'Publications', contact: 'Contact', settings: 'Settings' },
    about: { headline: { label: 'Headline', placeholder: 'Your headline', help: '' }, bio: { label: 'Bio', placeholder: 'Write about yourself', help: '' }, introVideo: { label: 'Intro Video', help: '', upload: 'Upload', remove: 'Remove' } },
    credentials: { credentialsList: { label: 'Credentials', placeholder: 'e.g., Ph.D.', help: '' }, yearsExperience: { label: 'Years Experience', placeholder: '' }, education: { title: 'Education', add: 'Add', degree: 'Degree', degreePlaceholder: '', institution: 'Institution', institutionPlaceholder: '', year: 'Year' }, licenses: { title: 'Licenses', add: 'Add', type: 'Type', typePlaceholder: '', number: 'Number', state: 'State', expiration: 'Expiration', verified: 'Verified' }, certifications: { title: 'Certifications', add: 'Add', name: 'Name', namePlaceholder: '', issuingBody: 'Issuing Body' } },
    practice: { specialties: { label: 'Specialties', help: '' }, approaches: { label: 'Approaches', help: '' }, ageGroups: { label: 'Age Groups', help: '' }, sessionTypes: { label: 'Session Types', help: '' }, languages: { label: 'Languages', placeholder: '', help: '' }, availability: { title: 'Availability', acceptingClients: 'Accepting', waitlistOnly: 'Waitlist', notAccepting: 'Not Accepting', telehealth: 'Telehealth', inPerson: 'In-Person' }, location: { title: 'Location', address: 'Address', city: 'City', stateProvince: 'State', postalCode: 'Postal', country: 'Country' }, fees: { title: 'Fees', showFees: 'Show Fees', sessionFee: 'Fee Range', min: 'Min', max: 'Max', currency: 'Currency', slidingScale: 'Sliding Scale', insurance: 'Insurance', insurancePlaceholder: '' } },
    contact: { title: 'Contact', email: { label: 'Email', help: '' }, phone: { label: 'Phone', help: '' }, social: { title: 'Social', website: 'Website', linkedin: 'LinkedIn' } },
    settings: { title: 'Settings', publicProfile: { label: 'Public Profile', help: '' }, slug: { label: 'Slug', help: '' } },
    actions: { save: 'Save', saving: 'Saving...', saved: 'Saved', cancel: 'Cancel', delete: 'Delete', preview: 'Preview' },
    completeness: { title: 'Completeness', description: '', complete: 'Complete', tips: { headline: '', bio: '', credentials: '', specialties: '', approaches: '' } },
    specialties: {} as Record<string, string>,
    approaches: {} as Record<string, string>,
    ageGroups: {} as Record<string, string>,
    sessionTypes: {} as Record<string, string>,
  },
} as any

export function useLanguage() {
  return {
    locale: 'en' as string,
    setLocale: (_l: string, _persist?: boolean) => {},
    t,
  }
}
