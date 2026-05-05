/*---------------------------------------------------------------------------------------------
 *  Copyright (C) 2026 Posit Software, PBC. All rights reserved.
 *  Licensed under the Elastic License 2.0. See LICENSE.txt for license information.
 *--------------------------------------------------------------------------------------------*/

/// <reference types="vitest/globals" />

import React from 'react';
import { screen } from '@testing-library/react';
import { VSBuffer } from '../../../../../base/common/buffer.js';
import { observableValue } from '../../../../../base/common/observable.js';
import { KeyCode, KeyMod } from '../../../../../base/common/keyCodes.js';
import { setupRTLRenderer } from '../../../../../test/vitest/reactTestingLibrary.js';
import { createTestContainer } from '../../../../../test/vitest/positronTestContainer.js';
import { stubInterface } from '../../../../../test/vitest/stubInterface.js';
import { ISize } from '../../../../../base/browser/positronReactRenderer.js';
import { IScopedContextKeyService } from '../../../../../platform/contextkey/common/contextkey.js';
import { MockContextKeyService } from '../../../../../platform/keybinding/test/common/mockKeybindingService.js';
import { POSITRON_NOTEBOOK_CELL_IMAGE_OUTPUT_COUNT, POSITRON_NOTEBOOK_OUTPUT_FOCUSED } from '../../browser/ContextKeysManager.js';
import { NotebookInstanceProvider } from '../../browser/NotebookInstanceProvider.js';
import { EnvironentProvider } from '../../browser/EnvironmentProvider.js';
import { NotebookCodeCell } from '../../browser/notebookCells/NotebookCodeCell.js';
import { CellKind } from '../../../notebook/common/notebookCommon.js';
import { CopyOutputImageAction } from '../../browser/positronNotebook.contribution.js';
import { createTestPositronNotebookInstance, TestCellInput } from './testPositronNotebookInstance.js';
import { CellSelectionType } from '../../browser/selectionMachine.js';
import { PositronNotebookCodeCell } from '../../browser/PositronNotebookCells/PositronNotebookCodeCell.js';

// Hoisted mock control: lets individual tests provide a real context key service.
const { mockUseCellScopedContextKeyService } = vi.hoisted(() => ({
	mockUseCellScopedContextKeyService: vi.fn(() => undefined as IScopedContextKeyService | undefined),
}));

// Mock heavy transitive deps that are irrelevant to output focus testing.
vi.mock('../../browser/notebookCells/NotebookCellActionBar.js', () => ({
	NotebookCellActionBar: () => null,
}));
vi.mock('../../browser/notebookCells/useCellContextKeys.js', () => ({
	useCellContextKeys: () => undefined,
}));
vi.mock('../../browser/notebookCells/CellContextKeyServiceProvider.js', () => ({
	CellScopedContextKeyServiceProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
	useCellScopedContextKeyService: (...args: unknown[]) => mockUseCellScopedContextKeyService(...args),
}));
vi.mock('../../browser/notebookCells/CellEditorMonacoWidget.js', () => ({
	CellEditorMonacoWidget: () => <div data-testid='mock-editor' />,
}));
vi.mock('../../browser/notebookCells/CellLeftActionMenu.js', () => ({
	CellLeftActionMenu: () => null,
}));
vi.mock('../../browser/notebookCells/CodeCellStatusFooter.js', () => ({
	CodeCellStatusFooter: () => null,
}));

function pngOutputItem() {
	return { mime: 'image/png', data: VSBuffer.fromString('iVBORw0KGgo=') };
}

describe('Notebook output focus state', () => {
	describe('POSITRON_NOTEBOOK_OUTPUT_FOCUSED context key', () => {
		const ctx = createTestContainer().withNotebookEditorServices().build();

		it('is defined with key positronNotebookOutputFocused', () => {
			expect(POSITRON_NOTEBOOK_OUTPUT_FOCUSED).toBeDefined();
			expect(POSITRON_NOTEBOOK_OUTPUT_FOCUSED.key).toBe('positronNotebookOutputFocused');
		});

		it('can be bound and set on a scoped context key service', () => {
			const cellWithImageOutput: TestCellInput = {
				source: 'plot()',
				language: 'python',
				mime: undefined,
				cellKind: CellKind.Code,
				outputs: [{
					outputId: 'output-1',
					outputs: [pngOutputItem()],
				}],
			};
			const notebook = createTestPositronNotebookInstance([cellWithImageOutput], ctx);

			const cellElement = document.createElement('div');
			const cellContextKeyService = notebook.scopedContextKeyService.createScoped(cellElement);
			ctx.disposables.add(cellContextKeyService);

			expect(cellContextKeyService.getContextKeyValue(POSITRON_NOTEBOOK_OUTPUT_FOCUSED.key)).toBe(undefined);

			const outputFocused = POSITRON_NOTEBOOK_OUTPUT_FOCUSED.bindTo(cellContextKeyService);
			outputFocused.set(true);
			expect(cellContextKeyService.getContextKeyValue(POSITRON_NOTEBOOK_OUTPUT_FOCUSED.key)).toBe(true);

			outputFocused.set(false);
			expect(cellContextKeyService.getContextKeyValue(POSITRON_NOTEBOOK_OUTPUT_FOCUSED.key)).toBe(false);
		});
	});

	describe('Output section DOM', () => {
		const ctx = createTestContainer()
			.withNotebookEditorServices()
			.withReactServices()
			.build();
		const rtl = setupRTLRenderer(() => ctx.reactServices);

		function renderCellWithOutput() {
			const cellWithImageOutput: TestCellInput = {
				source: 'plot()',
				language: 'python',
				mime: undefined,
				cellKind: CellKind.Code,
				outputs: [{
					outputId: 'output-1',
					outputs: [pngOutputItem()],
				}],
			};
			const notebook = createTestPositronNotebookInstance([cellWithImageOutput], ctx);
			const cell = notebook.cells.get()[0];
			notebook.selectionStateMachine.selectCell(cell, CellSelectionType.Normal);

			const environmentBundle = {
				size: observableValue<ISize>('test-size', { width: 800, height: 600 }),
				scopedContextKeyProviderCallback: () => stubInterface<IScopedContextKeyService>({}),
			};

			rtl.render(
				<NotebookInstanceProvider instance={notebook}>
					<EnvironentProvider environmentBundle={environmentBundle}>
						<NotebookCodeCell cell={cell as unknown as PositronNotebookCodeCell} />
					</EnvironentProvider>
				</NotebookInstanceProvider>
			);

			return { cell, notebook };
		}

		it('output section has tabIndex={0} making it focusable via Tab/click', () => {
			renderCellWithOutput();

			const outputSection = screen.getByTestId('cell-output');
			expect(outputSection).toHaveAttribute('tabindex', '0');
		});

		it('output section can receive focus', () => {
			renderCellWithOutput();

			const outputSection = screen.getByTestId('cell-output');
			outputSection.focus();
			expect(outputSection).toHaveFocus();
		});

		it('output section has accessible label', () => {
			renderCellWithOutput();

			const outputSection = screen.getByTestId('cell-output');
			expect(outputSection).toHaveAttribute('aria-label', 'Cell output');
		});
	});

	describe('Output focus sets context key', () => {
		const contextKeyService = new MockContextKeyService();

		beforeEach(() => {
			mockUseCellScopedContextKeyService.mockReturnValue(contextKeyService);
		});

		afterEach(() => {
			mockUseCellScopedContextKeyService.mockReturnValue(undefined);
		});

		const ctx = createTestContainer()
			.withNotebookEditorServices()
			.withReactServices()
			.build();
		const rtl = setupRTLRenderer(() => ctx.reactServices);

		function renderCellWithOutput() {
			const cellWithImageOutput: TestCellInput = {
				source: 'plot()',
				language: 'python',
				mime: undefined,
				cellKind: CellKind.Code,
				outputs: [{
					outputId: 'output-1',
					outputs: [pngOutputItem()],
				}],
			};
			const notebook = createTestPositronNotebookInstance([cellWithImageOutput], ctx);
			const cell = notebook.cells.get()[0];
			notebook.selectionStateMachine.selectCell(cell, CellSelectionType.Normal);

			const environmentBundle = {
				size: observableValue<ISize>('test-size', { width: 800, height: 600 }),
				scopedContextKeyProviderCallback: () => stubInterface<IScopedContextKeyService>({}),
			};

			rtl.render(
				<NotebookInstanceProvider instance={notebook}>
					<EnvironentProvider environmentBundle={environmentBundle}>
						<NotebookCodeCell cell={cell as unknown as PositronNotebookCodeCell} />
					</EnvironentProvider>
				</NotebookInstanceProvider>
			);

			return { cell, notebook };
		}

		it('sets positronNotebookOutputFocused to true when output section receives focus', () => {
			renderCellWithOutput();

			const outputSection = screen.getByTestId('cell-output');
			outputSection.focus();

			expect(contextKeyService.getContextKeyValue(POSITRON_NOTEBOOK_OUTPUT_FOCUSED.key)).toBe(true);
		});

		it('sets positronNotebookOutputFocused to false when output section loses focus', () => {
			renderCellWithOutput();

			const outputSection = screen.getByTestId('cell-output');
			outputSection.focus();
			expect(contextKeyService.getContextKeyValue(POSITRON_NOTEBOOK_OUTPUT_FOCUSED.key)).toBe(true);

			outputSection.blur();
			expect(contextKeyService.getContextKeyValue(POSITRON_NOTEBOOK_OUTPUT_FOCUSED.key)).toBe(false);
		});
	});

	describe('Focus preservation across cells', () => {
		const ctx = createTestContainer()
			.withNotebookEditorServices()
			.withReactServices()
			.build();
		const rtl = setupRTLRenderer(() => ctx.reactServices);

		it('focusing second cell output makes it active without losing focus', () => {
			const cells: TestCellInput[] = [
				{
					source: 'plot1()',
					language: 'python',
					mime: undefined,
					cellKind: CellKind.Code,
					outputs: [{ outputId: 'output-1', outputs: [pngOutputItem()] }],
				},
				{
					source: 'plot2()',
					language: 'python',
					mime: undefined,
					cellKind: CellKind.Code,
					outputs: [{ outputId: 'output-2', outputs: [pngOutputItem()] }],
				},
			];
			const notebook = createTestPositronNotebookInstance(cells, ctx);
			const notebookCells = notebook.cells.get();
			notebook.selectionStateMachine.selectCell(notebookCells[0], CellSelectionType.Normal);

			const environmentBundle = {
				size: observableValue<ISize>('test-size', { width: 800, height: 600 }),
				scopedContextKeyProviderCallback: () => stubInterface<IScopedContextKeyService>({}),
			};

			rtl.render(
				<NotebookInstanceProvider instance={notebook}>
					<EnvironentProvider environmentBundle={environmentBundle}>
						<NotebookCodeCell cell={notebookCells[0] as unknown as PositronNotebookCodeCell} />
						<NotebookCodeCell cell={notebookCells[1] as unknown as PositronNotebookCodeCell} />
					</EnvironentProvider>
				</NotebookInstanceProvider>
			);

			const outputSections = screen.getAllByTestId('cell-output');
			outputSections[1].focus();

			expect(outputSections[1]).toHaveFocus();
			expect(notebookCells[1].isActive.get()).toBe(true);
		});
	});

	describe('CopyOutputImageAction keybinding', () => {
		it('declares Cmd+C keybinding when output is focused and cell has exactly one image output', () => {
			const action = new CopyOutputImageAction();

			expect(action.desc.keybinding).toBeDefined();
			expect(action.desc.keybinding?.primary).toBe(KeyMod.CtrlCmd | KeyCode.KeyC);

			const whenClause = action.desc.keybinding?.when;
			expect(whenClause).toBeDefined();
			expect(whenClause?.serialize()).toContain(POSITRON_NOTEBOOK_OUTPUT_FOCUSED.key);
			expect(whenClause?.serialize()).toContain(POSITRON_NOTEBOOK_CELL_IMAGE_OUTPUT_COUNT.key);
		});

		it('has the correct action ID', () => {
			const action = new CopyOutputImageAction();
			expect(action.desc.id).toBe('positronNotebook.cell.copyOutputImage');
		});
	});
});
