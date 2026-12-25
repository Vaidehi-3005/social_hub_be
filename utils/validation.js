const { isValidDateString, compareDates } = require('./dateUtils');

const EVENT_TYPES = ['REEL', 'CAROUSEL', 'POST', 'STORY', 'OTHER'];
const EVENT_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'POSTED'];
const CAMPAIGN_STATUSES = ['PLANNED', 'ACTIVE', 'PAUSED', 'COMPLETED'];

function parsePositiveInt(raw) {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    return null;
  }
  return num;
}

function parseNonNegativeInt(value, defaultValue = 0) {
  if (value === undefined || value === null || value === '') {
    return { valid: true, value: defaultValue };
  }
  const num = Number(value);
  if (!Number.isInteger(num) || num < 0) {
    return { valid: false, value: null };
  }
  return { valid: true, value: num };
}

function validateClientPayload(body = {}) {
  const errors = {};

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) {
    errors.name = 'Client name is required.';
  }

  const businessType =
    typeof body.businessType === 'string' ? body.businessType.trim() : '';
  if (!businessType) {
    errors.businessType = 'Business type is required.';
  }

  const startDate =
    typeof body.startDate === 'string' ? body.startDate.trim() : '';
  if (!startDate) {
    errors.startDate = 'Start date is required.';
  } else if (!isValidDateString(startDate)) {
    errors.startDate = 'Start date must be a valid YYYY-MM-DD date.';
  }

  const endDate = typeof body.endDate === 'string' ? body.endDate.trim() : '';
  if (!endDate) {
    errors.endDate = 'End date is required.';
  } else if (!isValidDateString(endDate)) {
    errors.endDate = 'End date must be a valid YYYY-MM-DD date.';
  } else if (isValidDateString(startDate) && compareDates(endDate, startDate) < 0) {
    errors.endDate = 'End date must be on or after the start date.';
  }

  const reelsTargetResult = parseNonNegativeInt(body.reelsTarget, 0);
  if (!reelsTargetResult.valid) {
    errors.reelsTarget = 'Reels target must be a whole number of 0 or more.';
  }

  const postsTargetResult = parseNonNegativeInt(body.postsTarget, 0);
  if (!postsTargetResult.valid) {
    errors.postsTarget = 'Posts target must be a whole number of 0 or more.';
  }

  const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const email = rawEmail || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Please enter a valid client email address.';
  }

  const rawPassword = typeof body.password === 'string' ? body.password : '';
  const password = rawPassword ? rawPassword : null;
  if (password && password.length < 6) {
    errors.password = 'Password must be at least 6 characters.';
  }
  if (password && !email) {
    errors.email = 'Client email is required when setting a password.';
  }

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    errors,
    data: valid
      ? {
          name,
          businessType,
          email,
          password,
          startDate,
          endDate,
          reelsTarget: reelsTargetResult.value,
          postsTarget: postsTargetResult.value,
        }
      : null,
  };
}

function validateEventPayload(body = {}, clientRange, existing = null, options = {}) {
  const { requireConcept = false } = options;
  const errors = {};

  const date =
    body.date !== undefined
      ? typeof body.date === 'string'
        ? body.date.trim()
        : ''
      : existing
        ? existing.date
        : '';

  if (!date) {
    errors.date = 'Date is required.';
  } else if (!isValidDateString(date)) {
    errors.date = 'Date must be a valid YYYY-MM-DD date.';
  } else if (
    clientRange &&
    (compareDates(date, clientRange.startDate) < 0 ||
      compareDates(date, clientRange.endDate) > 0)
  ) {
    errors.date = `Date must be between ${clientRange.startDate} and ${clientRange.endDate}.`;
  }

  const rawType =
    body.type !== undefined ? body.type : existing ? existing.type : undefined;
  const type = typeof rawType === 'string' ? rawType.trim().toUpperCase() : '';
  if (!EVENT_TYPES.includes(type)) {
    errors.type = `Type must be one of: ${EVENT_TYPES.join(', ')}.`;
  }

  const rawCustomName =
    body.customName !== undefined
      ? body.customName
      : existing
        ? existing.customName
        : '';
  const trimmedCustomName =
    typeof rawCustomName === 'string' ? rawCustomName.trim() : '';
  let customName = null;
  if (type === 'OTHER') {
    if (!trimmedCustomName) {
      errors.customName = 'Custom name is required when type is Other.';
    } else {
      customName = trimmedCustomName;
    }
  }

  const rawTime =
    body.time !== undefined ? body.time : existing ? existing.time : null;
  const time =
    typeof rawTime === 'string' && rawTime.trim() !== ''
      ? rawTime.trim().slice(0, 20)
      : null;

  const rawTitle =
    body.title !== undefined ? body.title : existing ? existing.title : '';
  const title = typeof rawTitle === 'string' ? rawTitle.trim() : '';
  if (!title) {
    errors.title = 'Title is required.';
  }

  const rawConcept =
    body.concept !== undefined ? body.concept : existing ? existing.concept : null;
  const concept =
    typeof rawConcept === 'string' && rawConcept.trim() !== ''
      ? rawConcept.trim()
      : null;
  if (requireConcept && !concept) {
    errors.concept = 'Concept is required.';
  }

  const rawNotes =
    body.notes !== undefined ? body.notes : existing ? existing.notes : null;
  const notes =
    typeof rawNotes === 'string' && rawNotes.trim() !== ''
      ? rawNotes.trim()
      : null;

  const rawLink =
    body.link !== undefined ? body.link : existing ? existing.link : null;
  const link =
    typeof rawLink === 'string' && rawLink.trim() !== ''
      ? rawLink.trim()
      : null;

  const rawStatus =
    body.status !== undefined &&
    body.status !== null &&
    !(typeof body.status === 'string' && body.status.trim() === '')
      ? body.status
      : existing
        ? existing.status
        : 'NOT_STARTED';
  const status =
    typeof rawStatus === 'string' ? rawStatus.trim().toUpperCase() : '';
  if (!EVENT_STATUSES.includes(status)) {
    errors.status = `Status must be one of: ${EVENT_STATUSES.join(', ')}.`;
  }

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    errors,
    data: valid
      ? {
          date,
          time,
          type,
          customName,
          title,
          concept,
          notes,
          link,
          status,
        }
      : null,
  };
}

function validateCampaignPayload(body = {}, existing = null) {
  const errors = {};

  const pickTrimmed = (field) => {
    const raw =
      body[field] !== undefined ? body[field] : existing ? existing[field] : null;
    return typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : null;
  };

  const title = pickTrimmed('title');
  if (!title) {
    errors.title = 'Campaign title is required.';
  }

  const budget = pickTrimmed('budget');
  const objective = pickTrimmed('objective');
  const cta = pickTrimmed('cta');
  const duration = pickTrimmed('duration');
  const platform = pickTrimmed('platform');
  const notes = pickTrimmed('notes');
  const link = pickTrimmed('link');

  const startDate = pickTrimmed('startDate');
  if (startDate && !isValidDateString(startDate)) {
    errors.startDate = 'Start date must be a valid YYYY-MM-DD date.';
  }

  const endDate = pickTrimmed('endDate');
  if (endDate && !isValidDateString(endDate)) {
    errors.endDate = 'End date must be a valid YYYY-MM-DD date.';
  } else if (
    startDate &&
    endDate &&
    isValidDateString(startDate) &&
    compareDates(endDate, startDate) < 0
  ) {
    errors.endDate = 'End date must be on or after start date.';
  }

  const rawStatus =
    body.status !== undefined
      ? body.status
      : existing
        ? existing.status
        : 'PLANNED';
  const status =
    typeof rawStatus === 'string' ? rawStatus.trim().toUpperCase() : '';
  if (!CAMPAIGN_STATUSES.includes(status)) {
    errors.status = `Status must be one of: ${CAMPAIGN_STATUSES.join(', ')}.`;
  }

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    errors,
    data: valid
      ? {
          title,
          budget,
          objective,
          cta,
          duration,
          startDate,
          endDate,
          platform,
          status,
          notes,
          link,
        }
      : null,
  };
}

module.exports = {
  EVENT_TYPES,
  EVENT_STATUSES,
  CAMPAIGN_STATUSES,
  parsePositiveInt,
  validateClientPayload,
  validateEventPayload,
  validateCampaignPayload,
};
