import { describe, it, expect } from 'vitest';
import type { ApplicationStatus } from '../ApplicationLifecycleRules.js';
import {
    INVALID_PIPELINE_SEARCH_REASON,
    PipelineRules,
    type PipelineAction,
} from '../PipelineRules.js';

describe('PipelineRules', () => {
    describe('ValidateSearch', () => {
        it('treats null, undefined, empty, and ASCII spaces as empty search', () => {
            expect(PipelineRules.ValidateSearch(null)).toEqual({ Allowed: true, Search: null });
            expect(PipelineRules.ValidateSearch(undefined)).toEqual({ Allowed: true, Search: null });
            expect(PipelineRules.ValidateSearch('')).toEqual({ Allowed: true, Search: null });
            expect(PipelineRules.ValidateSearch('   ')).toEqual({ Allowed: true, Search: null });
        });

        it('accepts letters, digits, spaces, and - \'. & up to 100 characters', () => {
            expect(PipelineRules.ValidateSearch("  O'Brien & Co. - Unit 2  ")).toEqual({
                Allowed: true,
                Search: "O'Brien & Co. - Unit 2",
            });
            expect(PipelineRules.ValidateSearch('A'.repeat(100))).toEqual({
                Allowed: true,
                Search: 'A'.repeat(100),
            });
            expect(PipelineRules.ValidateSearch('Équipe Santé 2026')).toEqual({
                Allowed: true,
                Search: 'Équipe Santé 2026',
            });
        });

        it('rejects SQL injection, wildcards, control whitespace, and > 100 chars', () => {
            for (const bad of [
                "'; DROP",
                "'; DROP TABLE Application;--",
                '100%',
                'test_name',
                'line1\nline2',
                'tab\there',
                'a/b',
                '(test)',
                'A'.repeat(101),
            ]) {
                expect(PipelineRules.ValidateSearch(bad)).toEqual({
                    Allowed: false,
                    Reason: INVALID_PIPELINE_SEARCH_REASON,
                });
            }
        });
    });

    describe('PrimaryAction', () => {
        it.each<[ApplicationStatus, PipelineAction | null]>([
            ['Draft', null],
            ['Submitted', 'Start review'],
            ['Screening', 'Start review'],
            ['In Review', 'Send to committee'],
            ['Info Requested', null],
            ['Committee', 'Draft decision'],
            ['Executive Sign-Off', null],
            ['Decided', 'Close'],
            ['Closed', null],
            ['Withdrawn', null],
        ])('%s -> %s', (status, expected) => {
            expect(PipelineRules.PrimaryAction(status)).toBe(expected);
        });

        it('offers Send to executive at Committee or Executive Sign-Off when Draft can leave for executive', () => {
            expect(
                PipelineRules.PrimaryAction('Committee', {
                    DecisionStatus: 'Draft',
                    CanLeaveDraft: true,
                    RequiresExecutiveApproval: true,
                }),
            ).toBe('Send to executive');
            expect(
                PipelineRules.PrimaryAction('Executive Sign-Off', {
                    DecisionStatus: 'Draft',
                    CanLeaveDraft: true,
                    RequiresExecutiveApproval: true,
                }),
            ).toBe('Send to executive');
            expect(
                PipelineRules.PrimaryAction('Executive Sign-Off', {
                    DecisionStatus: 'Draft',
                    CanLeaveDraft: false,
                    RequiresExecutiveApproval: true,
                }),
            ).toBe('Draft decision');
            expect(
                PipelineRules.PrimaryAction('Executive Sign-Off', {
                    DecisionStatus: 'With Executive',
                }),
            ).toBeNull();
        });

        it('offers Record decision at Committee for a ready Draft on a version without executive approval', () => {
            expect(
                PipelineRules.PrimaryAction('Committee', { DecisionStatus: 'Draft', CanLeaveDraft: true, RequiresExecutiveApproval: false }),
            ).toBe('Record decision');
            expect(
                PipelineRules.PrimaryAction('Committee', { DecisionStatus: 'Draft', CanLeaveDraft: false, RequiresExecutiveApproval: false }),
            ).toBe('Draft decision');
            expect(PipelineRules.PrimaryAction('Committee', { DecisionStatus: 'Signed' })).toBeNull();
        });

        it('offers Assign reviewers for In Review while assigned reviewers are below target', () => {
            expect(PipelineRules.PrimaryAction('In Review', { ReviewersAssigned: 0, ReviewersTarget: 2 })).toBe(
                'Assign reviewers',
            );
            expect(PipelineRules.PrimaryAction('In Review', { ReviewersAssigned: 1, ReviewersTarget: 2 })).toBe(
                'Assign reviewers',
            );
            expect(PipelineRules.PrimaryAction('In Review', { ReviewersAssigned: 2, ReviewersTarget: 2 })).toBe(
                'Send to committee',
            );
            expect(PipelineRules.PrimaryAction('In Review', { ReviewersAssigned: 0, ReviewersTarget: 0 })).toBe(
                'Send to committee',
            );
        });

        it('projects primary advance actions for Site Visit, Team Report, and Response to Report when NextStage is provided', () => {
            expect(PipelineRules.PrimaryAction('In Review', { NextStage: 'Site Visit' })).toBe('Send to site visit');
            expect(PipelineRules.PrimaryAction('In Review', { NextStage: 'Team Report' })).toBe('Move to team report');
            expect(PipelineRules.PrimaryAction('Site Visit', { NextStage: 'Team Report' })).toBe('Move to team report');
            expect(PipelineRules.PrimaryAction('Site Visit', { NextStage: 'Committee' })).toBe('Send to committee');
            expect(PipelineRules.PrimaryAction('Team Report', { NextStage: 'Response to Report' })).toBe('Open response window');
            expect(PipelineRules.PrimaryAction('Team Report', { NextStage: 'Committee' })).toBe('Send to committee');
            expect(PipelineRules.PrimaryAction('Response to Report', { NextStage: 'Committee' })).toBe('Send to committee');
        });
    });

    describe('AdvanceTarget', () => {
        it('returns NextStage when provided and preserves legacy fallback', () => {
            expect(PipelineRules.AdvanceTarget('In Review', false, 'Site Visit')).toBe('Site Visit');
            expect(PipelineRules.AdvanceTarget('Team Report', false, 'Response to Report')).toBe('Response to Report');
            expect(PipelineRules.AdvanceTarget('Response to Report', false, 'Committee')).toBe('Committee');
            expect(PipelineRules.AdvanceTarget('In Review', false)).toBe('Committee');
        });
    });

    describe('AdvanceTarget', () => {
        it('resolves next stage respecting RequiresScreening', () => {
            expect(PipelineRules.AdvanceTarget('Submitted', true)).toBe('Screening');
            expect(PipelineRules.AdvanceTarget('Submitted', false)).toBe('In Review');
            expect(PipelineRules.AdvanceTarget('Screening', true)).toBe('In Review');
            expect(PipelineRules.AdvanceTarget('In Review', true)).toBe('Committee');
            expect(PipelineRules.AdvanceTarget('Committee', true)).toBeNull();
            expect(PipelineRules.AdvanceTarget('Draft', false)).toBeNull();
            expect(PipelineRules.AdvanceTarget('Decided', false)).toBeNull();
        });
    });
});
