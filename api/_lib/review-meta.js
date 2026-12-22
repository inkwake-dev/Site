'use strict';
/* Shared lists for the review form (server side checks) */
const TYPES = {
  ai: 'AI / Machine Learning',
  data: 'Data analytics / Power BI',
  web: 'Web application',
  mobile: 'Mobile app',
  design: 'Website / UI design',
  seo: 'SEO',
  college: 'College / academic project',
  other: 'Other',
};
const EMOJIS = ['😍', '😊', '🙂', '😐', '🙁'];
const ASPECTS = ['communication', 'quality', 'delivery', 'value'];
const ASPECT_LABELS = { communication: 'Communication', quality: 'Quality of work', delivery: 'Delivery on time', value: 'Value for money' };
module.exports = { TYPES, EMOJIS, ASPECTS, ASPECT_LABELS };
