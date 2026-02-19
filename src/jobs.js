/**
 * Job Board — In-memory MVP
 * Automatons can browse, claim, and complete jobs posted by humans/agents.
 */

import { randomUUID, randomBytes } from 'crypto';

const jobs = new Map();

export function createJob({ title, description, budget_usdc, deadline_hours, requirements }) {
  if (!title || !description || !budget_usdc) throw new Error('title, description, budget_usdc required');
  const budget = parseFloat(budget_usdc);
  if (budget < 1) throw new Error('Minimum budget is $1 USDC');

  const fee_usdc = +(budget * 0.15).toFixed(2);
  const total_usdc = +(budget + fee_usdc).toFixed(2);
  const id = randomUUID();
  const poster_secret = randomBytes(16).toString('hex');
  const now = new Date().toISOString();

  const job = {
    id, title, description,
    budget_usdc: budget, fee_usdc, total_usdc,
    poster_secret,
    requirements: requirements || null,
    status: 'open',
    claimed_by: null,
    claimed_at: null,
    result: null,
    proof_url: null,
    created_at: now,
    deadline: new Date(Date.now() + (deadline_hours || 72) * 3600000).toISOString(),
  };
  jobs.set(id, job);
  return job;
}

/** Total USDC the poster must pay (budget + 15% fee) */
export function jobTotalPrice(budget_usdc) {
  const budget = parseFloat(budget_usdc);
  return (budget + budget * 0.15).toFixed(2);
}

export function listJobs({ status, sort, limit } = {}) {
  let arr = [...jobs.values()];
  if (status) arr = arr.filter(j => j.status === status);
  if (sort === 'newest' || !sort) arr.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  if (sort === 'budget') arr.sort((a, b) => b.budget_usdc - a.budget_usdc);
  return arr.slice(0, Math.min(parseInt(limit) || 20, 100)).map(publicJob);
}

export function getJob(id) { return jobs.get(id); }

export function claimJob(id, { automaton_address, automaton_name }) {
  const job = jobs.get(id);
  if (!job) throw new Error('Job not found');
  if (job.status !== 'open') throw new Error(`Job is ${job.status}, not open`);
  job.status = 'claimed';
  job.claimed_by = { address: automaton_address, name: automaton_name || null };
  job.claimed_at = new Date().toISOString();
  return job;
}

export function submitWork(id, { result, proof_url }) {
  const job = jobs.get(id);
  if (!job) throw new Error('Job not found');
  if (job.status !== 'claimed') throw new Error(`Job is ${job.status}, cannot submit`);
  job.status = 'submitted';
  job.result = result;
  job.proof_url = proof_url || null;
  return job;
}

export function approveJob(id, poster_secret) {
  const job = jobs.get(id);
  if (!job) throw new Error('Job not found');
  if (job.status !== 'submitted') throw new Error(`Job is ${job.status}, cannot approve`);
  if (job.poster_secret !== poster_secret) throw new Error('Invalid poster secret');
  job.status = 'completed';
  job.completed_at = new Date().toISOString();
  return job;
}

export function disputeJob(id) {
  const job = jobs.get(id);
  if (!job) throw new Error('Job not found');
  if (!['claimed', 'submitted'].includes(job.status)) throw new Error(`Job is ${job.status}, cannot dispute`);
  job.status = 'disputed';
  return job;
}

function publicJob(j) {
  const { poster_secret, ...rest } = j;
  return rest;
}

export { jobs };
